/** A typed share count and price reach the trade log as typed. Without them the quote prices the fill. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { resetRateLimits } from '@/lib/ratelimit';

const saved = vi.hoisted(() => ({ currency: 'USD' as string | null }));
const quoted = vi.hoisted(() => ({ symbol: 'NVDA', currency: 'USD' as string | undefined }));
type Answer = { data: { id: string } | null; error: { message: string; code: string } | null };
const rpc = vi.hoisted(() => vi.fn(async (_name: string, _args: Record<string, unknown>): Promise<Answer> => ({ data: { id: 'log-1' }, error: null })));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { symbol: 'NVDA', base_currency: saved.currency } }) }) }) }),
    rpc,
  }),
  createSupabaseServiceClient: () => null,
}));
vi.mock('@/lib/market/quote', () => {
  const quote = async () => ({ valid: true, symbol: quoted.symbol, price: 200, currency: quoted.currency });
  return { lookupMarketQuote: quote, lookupMarketQuoteUncached: quote };
});
vi.mock('@/lib/messaging/next-step', () => ({ countTradeAfterMessage: async () => {} }));

import { POST } from '../route';

const asked = (body: unknown, method = 'POST') => new NextRequest('http://lyra.test/api/trades', { method, body: JSON.stringify(body) });

const post = async (body: Record<string, unknown>) =>
  (await (await POST(asked({ side: 'buy', symbol: 'NVDA', ...body }))).json()) as { ok: boolean };

describe('POST /api/trades', () => {
  beforeEach(() => {
    resetRateLimits();
    rpc.mockClear();
    saved.currency = 'USD';
    quoted.symbol = 'NVDA';
    quoted.currency = 'USD';
  });

  it('declines, saving nothing, a name whose currency cannot be told (VOD.L quoted in pence)', async () => {
    quoted.symbol = 'VOD.L';
    quoted.currency = 'GBp';
    const res = (await post({ symbol: 'VOD.L', notional: 500 })) as { ok: boolean; error?: string; code?: string };
    expect(res.ok).toBe(false);
    expect(res.code).toBe('currency_unknown');
    expect(res.error).toContain('could not tell which currency VOD.L trades in');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('reads a quote with no currency by its listing, and sends that, never a blanket USD', async () => {
    quoted.symbol = 'BHP.AX';
    quoted.currency = undefined;
    saved.currency = 'AUD';
    expect((await post({ symbol: 'BHP.AX', notional: 500, shares: 10, price: 50 })).ok).toBe(true);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_currency: 'AUD' });
  });

  it('saves no day when the reader says they do not know it, and never drops a day they gave', async () => {
    await post({ notional: 1, shares: 2, price: 50, dayUnknown: true });
    await post({ notional: 1, shares: 2, price: 50, dayUnknown: true, tradedOn: '2026-12-01', timezone: 'UTC' });
    await post({ notional: 1, shares: 2, price: 50 });
    // Chat's buy with no day still means today, which the database fills in.
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(['log_buy_trade_day_unknown', 'log_buy_trade', 'log_buy_trade']);
    // The database refuses a call with an argument its function does not have.
    expect(rpc.mock.calls[0][1]).not.toHaveProperty('p_traded_on');
    expect(rpc.mock.calls[1][1]).toMatchObject({ p_traded_on: '2026-12-01' });
  });

  it('refuses a day no one bought on, and keeps one from decades ago', async () => {
    for (const tradedOn of ['0024-03-08', '0002-03-08', '1899-12-31']) {
      expect(await post({ notional: 1, shares: 2, price: 50, tradedOn, timezone: 'UTC' })).toEqual({ ok: false, error: 'Check the year, which must be 1900 or later.' });
    }
    expect(rpc).not.toHaveBeenCalled();
    expect((await post({ notional: 1, shares: 2, price: 50, tradedOn: '1974-03-08', timezone: 'UTC' })).ok).toBe(true);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_traded_on: '1974-03-08' });
  });

  it.each(['PGRST202', '42883'])('says nothing was saved, in plain words, when the database cannot keep a buy with no day (%s)', async (code) => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Could not find the function public.log_buy_trade_day_unknown(p_currency) in the schema cache', code } });
    expect(await post({ notional: 1, shares: 2, price: 50, dayUnknown: true })).toEqual({ ok: false, error: "Lyra couldn't save this without a day, so nothing was saved." });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('declines a trade, and links to setting it, when the reader has saved no currency', async () => {
    saved.currency = null;
    const res = (await post({ notional: 500 })) as { ok: boolean; error?: string; code?: string };
    expect(res.ok).toBe(false);
    expect(res.code).toBe('currency_not_set');
    expect(res.error).toContain('/onboarding?beat=capital&only=1');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('says it could not confirm, never a refusal, when the database\'s answer is lost', async () => {
    const send = () => POST(asked({ side: 'buy', symbol: 'NVDA', shares: 10, price: 180 }));
    // What the Supabase client gives when the connection drops: no throw, and an error with an empty code.
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'TypeError: fetch failed', code: '' } });
    const lost = await send();
    expect(lost.status).toBe(503);
    expect(((await lost.json()) as { error: string }).error).toMatch(/could not confirm.*check your trade log/);
    // The database's own refusal keeps its words.
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Not enough available cash.', code: 'P0001' } });
    const refused = await send();
    expect(refused.status).toBe(400);
    expect(((await refused.json()) as { error: string }).error).toBe('Not enough available cash.');
  });

  it('logs the typed count and price, and their product as the amount', async () => {
    expect((await post({ notional: 1, shares: 10, price: 180 })).ok).toBe(true);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_quantity_delta: 10, p_fill_price: 180, p_notional: 1800 });
  });

  it('prices an amount-only trade from the quote', async () => {
    await post({ notional: 500 });
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_quantity_delta: 2.5, p_fill_price: 200, p_notional: 500 });
  });

  it('refuses half of a typed pair rather than fall back to the quote', async () => {
    for (const body of [{ notional: 1800, shares: 10 }, { notional: 1800, price: 180 }, { notional: 1800, shares: -1, price: 180 }]) {
      expect((await post(body)).ok).toBe(false);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it('passes a typed fee and day to the log, only with a typed count and price (row 396)', async () => {
    expect((await post({ notional: 1, shares: 5, price: 120, fee: 9.5, tradedOn: '2026-12-02' })).ok).toBe(true);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_notional: 600, p_fee: 9.5, p_traded_on: '2026-12-02' });
    rpc.mockClear();
    await post({ notional: 500, fee: 9.5, tradedOn: '2026-12-02' });
    expect(rpc.mock.calls[0][1]).not.toHaveProperty('p_fee');
    expect(rpc.mock.calls[0][1]).not.toHaveProperty('p_traded_on');
    rpc.mockClear();
    await post({ notional: 1, shares: 5, price: 120 });
    expect(rpc.mock.calls[0][1]).not.toHaveProperty('p_fee');
  });

  it('refuses a negative fee, a made-up day and a future day', async () => {
    for (const extra of [{ fee: -1 }, { tradedOn: '2026-02-30' }, { tradedOn: 'yesterday' }, { tradedOn: '2999-01-01' }]) {
      expect((await post({ notional: 1, shares: 5, price: 120, ...extra })).ok).toBe(false);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it('a chat card post with a fee, a day and the reader\'s zone is saved by the route with all three', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T20:30:00Z')); // 11 Dec in Sydney
    expect((await post({ notional: 1, shares: 5, price: 120, fee: 9.5, tradedOn: '2026-12-11', timezone: 'Australia/Sydney' })).ok).toBe(true);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_notional: 600, p_fee: 9.5, p_traded_on: '2026-12-11' });
    vi.useRealTimers();
  });

  it("decides today in the reader's zone, not UTC (a Sydney reader just after midnight)", async () => {
    const { localDayIso } = await import('@/lib/local-day');
    const { latestDayAnywhere } = await import('@/lib/latest-day-anywhere');
    const utcMorning = new Date('2026-12-10T20:30:00Z'); // 07:30 on 11 Dec in Sydney
    expect(localDayIso(utcMorning, 'Australia/Sydney')).toBe('2026-12-11');
    expect(localDayIso(utcMorning, 'America/New_York')).toBe('2026-12-10');
    // With no usable zone the bound is the latest day anywhere on earth (UTC+14), never the UTC day.
    expect(latestDayAnywhere(utcMorning)).toBe('2026-12-11');
    expect(latestDayAnywhere(new Date('2026-12-10T09:59:00Z'))).toBe('2026-12-10');
    expect(latestDayAnywhere(new Date('2026-12-10T10:00:00Z'))).toBe('2026-12-11');
  });

  it('accepts a Sydney reader typing their own today just after midnight there', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T20:30:00Z')); // 11 Dec in Sydney, still the 10th in UTC
    expect((await post({ notional: 1, shares: 5, price: 120, tradedOn: '2026-12-11', timezone: 'Australia/Sydney' })).ok).toBe(true);
    expect((await post({ notional: 1, shares: 5, price: 120, tradedOn: '2026-12-12', timezone: 'Australia/Sydney' })).ok).toBe(false);
    vi.useRealTimers();
  });

  it('keeps no more than 2,000 characters of the sentence a buy was typed as', async () => {
    expect((await post({ shares: 5, price: 120, rawText: 'b'.repeat(3000), source: 's'.repeat(90) })).ok).toBe(true);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_raw_text: 'b'.repeat(2000), p_source: 's'.repeat(40) });
  });
});
