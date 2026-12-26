/** A trade the database refuses, logged or undone, is told in plain words that are true. The database's own words never reach the reader. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { resetRateLimits } from '@/lib/ratelimit';

type Refusal = { code: string; message: string };
const rpc = vi.hoisted(() => vi.fn(async (): Promise<{ data: null; error: Refusal }> => ({ data: null, error: { code: '', message: '' } })));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { symbol: 'NVDA', base_currency: 'USD' } }) }) }) }),
    rpc,
  }),
  createSupabaseServiceClient: () => null,
}));
vi.mock('@/lib/market/quote', () => {
  const quote = async () => ({ valid: true, symbol: 'NVDA', price: 200, currency: 'USD' });
  return { lookupMarketQuote: quote, lookupMarketQuoteUncached: quote };
});
vi.mock('@/lib/messaging/next-step', () => ({ countTradeAfterMessage: async () => {} }));

import { DELETE, POST } from '../route';

const asked = (body: unknown, method = 'POST') => new NextRequest('http://lyra.test/api/trades', { method, body: JSON.stringify(body) });

const ask = async (call: typeof POST, body: unknown, error: Refusal) => {
  rpc.mockResolvedValueOnce({ data: null, error });
  const res = await call(asked(body, call === DELETE ? 'DELETE' : 'POST'));
  return { status: res.status, error: ((await res.json()) as { error: string }).error };
};
const log = (error: Refusal) => ask(POST, { side: 'buy', symbol: 'NVDA', shares: 5, price: 100, tradedOn: '2026-12-21' }, error);
const logNoDay = (error: Refusal) => ask(POST, { side: 'buy', symbol: 'NVDA', shares: 5, price: 100, dayUnknown: true }, error);
const undo = (error: Refusal) => ask(DELETE, { id: 'log-1' }, error);

const DUPLICATE = { code: '23505', message: 'duplicate key value violates unique constraint "uq_portfolio_positions_lot"' };
const TIMEOUT = { code: '57014', message: 'canceling statement due to statement timeout' };
const DATABASE_WORDS = /duplicate|constraint|uq_|statement|violates|fetch failed/i;

describe('a trade the database refuses', () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  beforeEach(() => {
    logged.mockClear();
    resetRateLimits();
  });

  it('says the same buy is already saved, and that nothing was logged', async () => {
    const refused = await log(DUPLICATE);
    expect(refused.status).toBe(400);
    expect(refused.error).toMatch(/not logged and your cash is as it was.*already has NVDA saved at this price on this day/);
    expect(refused.error).not.toMatch(DATABASE_WORDS);
    expect(String(logged.mock.calls[0]?.[0])).toContain('23505');
  });

  it('says nothing was saved for any other refusal', async () => {
    const refused = await log(TIMEOUT);
    expect(refused.error).toBe('Lyra could not log this trade, so nothing was saved and your cash is as it was.');
  });

  it('keeps its own words for a buy with no day', async () => {
    for (const code of ['PGRST202', '42883']) {
      expect(await logNoDay({ code, message: 'Could not find the function' })).toEqual({ status: 400, error: "Lyra couldn't save this without a day, so nothing was saved." });
    }
    expect((await logNoDay(DUPLICATE)).error).toMatch(/already has NVDA saved at this price with today as its day/);
    expect((await logNoDay({ code: '', message: 'TypeError: fetch failed' })).status).toBe(503);
  });

  it('leaves the cash sentence as the form reads it, so it can offer to set the cash', async () => {
    const sentence = 'Set available cash in onboarding before logging trades.';
    expect((await log({ code: 'P0001', message: sentence })).error).toBe(sentence);
  });

  it('passes on a sentence written for the reader, on a log and on an undo', async () => {
    expect((await log({ code: 'P0001', message: 'Not enough available cash. You have 20.00.' })).error).toBe('Not enough available cash. You have 20.00.');
    expect((await undo({ code: 'P0001', message: 'Trade log is not undoable.' })).error).toBe('Trade log is not undoable.');
    expect(logged).not.toHaveBeenCalled();
  });

  it('says an undo was refused, or could not be confirmed when its answer was lost', async () => {
    expect((await undo(TIMEOUT)).error).toBe('Lyra could not undo this trade, so nothing was changed.');
    const lost = await undo({ code: '', message: 'TypeError: fetch failed' });
    expect(lost.error).toMatch(/could not confirm this was undone, so check your trade log/);
  });
});
