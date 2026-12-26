/** A sale the reader says they made reaches the database as typed, with its own undo. Nothing here places an order. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { resetRateLimits } from '@/lib/ratelimit';

type Answer = { data: Record<string, unknown> | null; error: { message: string; code: string } | null };
const rpc = vi.hoisted(() => vi.fn(async (_name: string, _args: Record<string, unknown>): Promise<Answer> => ({ data: { id: 'log-9', side: 'sell' }, error: null })));
/** The row DELETE reads to tell a sale from a buy. */
const stored = vi.hoisted(() => ({ side: 'sell' as string | undefined }));
/** The reader's open holdings of the name, and the name's split history as Lyra read it (null: it could not be read). */
const book = vi.hoisted(() => ({
  lots: [{ quantity: 10, average_buy_price: 150, purchase_date: '2026-06-01' }] as Array<{ quantity: number; average_buy_price: number | null; purchase_date: string | null }>,
  history: { splits: [], dividends: [], closes: {} } as { splits: Array<{ date: string; factor: number; label: string }>; dividends: never[]; closes: Record<string, number>; splitsKnown?: boolean } | null,
  /** The moment the split list had to be read from. */
  from: [] as number[],
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: table === 'user_trade_logs' ? (stored.side ? { side: stored.side } : null) : { symbol: 'NVDA', base_currency: 'USD' } }),
          // portfolio_positions: the open lots of one name.
          eq: async () => ({ data: book.lots, error: null }),
        }),
      }),
    }),
    rpc,
  }),
  createSupabaseServiceClient: () => null,
}));
vi.mock('@/lib/market/quote', () => {
  const quote = async () => ({ valid: true, symbol: 'NVDA', price: 200, currency: 'USD' });
  return { lookupMarketQuote: quote, lookupMarketQuoteUncached: quote };
});
vi.mock('@/lib/messaging/next-step', () => ({ countTradeAfterMessage: async () => {} }));
vi.mock('@/lib/market/corporate-actions', () => ({ readHoldingActions: async (_symbols: string[], _now: number, _fetch: unknown, from = 0) => (book.from.push(from), { NVDA: book.history }) }));

import { DELETE, POST } from '../route';

const asked = (body: unknown, method = 'POST') => new NextRequest('http://lyra.test/api/trades', { method, body: JSON.stringify(body) });

type Reply = { ok: boolean; error?: string; code?: string; data?: Record<string, unknown> };
const send = async (call: typeof POST, body: Record<string, unknown>) => {
  const res = await call(asked(body, call === DELETE ? 'DELETE' : 'POST'));
  return { status: res.status, ...((await res.json()) as Reply) };
};
const sell = (body: Record<string, unknown> = {}) => send(POST, { side: 'sell', symbol: 'NVDA', shares: 4, price: 180.5, ...body });
const raw = (route: typeof POST, body: unknown) => route(asked(body, route === DELETE ? 'DELETE' : 'POST'));

beforeEach(() => {
  resetRateLimits();
  rpc.mockClear();
  stored.side = 'sell';
  book.lots = [{ quantity: 10, average_buy_price: 150, purchase_date: '2026-06-01' }];
  book.history = { splits: [], dividends: [], closes: {} };
  book.from = [];
});

describe('POST /api/trades with a sale', () => {
  it('sends the typed count and price to the sale function, and never to the buy', async () => {
    const res = await sell({ fee: 9.5, tradedOn: '2026-12-01', timezone: 'UTC', source: 'chat' });
    expect(res.ok).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0]).toEqual(['log_sell_trade', { p_symbol: 'NVDA', p_quantity: 4, p_fill_price: 180.5, p_source: 'chat', p_raw_text: null, p_currency: 'USD', p_fee: 9.5, p_traded_on: '2026-12-01' }]);
  });

  it('checks a list of splits read now, never one kept from earlier in the day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-07T16:00:00Z'));
    await sell({ tradedOn: '2026-12-07', timezone: 'America/New_York' });
    vi.useRealTimers();
    expect(book.from).toEqual([Date.parse('2026-12-07T16:00:00Z')]);
  });

  it("leaves out a fee that was not typed, and sends the reader's own today when no day was", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 21 Dec 22:30 UTC is already 22 Dec in Sydney: the day saved is the reader's, never the database's UTC date.
    vi.setSystemTime(new Date('2026-12-21T22:30:00Z'));
    await sell({ timezone: 'Australia/Sydney' });
    vi.useRealTimers();
    expect(rpc.mock.calls[0][1]).toEqual({ p_symbol: 'NVDA', p_quantity: 4, p_fill_price: 180.5, p_source: 'chat', p_raw_text: null, p_currency: 'USD', p_traded_on: '2026-12-22' });
  });

  it('refuses a sale whose day is not known, saving nothing: it is never saved as today', async () => {
    const res = await sell({ dayUnknown: true });
    expect(res).toMatchObject({ ok: false, status: 400, error: 'A sale needs its day, so nothing was logged: leave the day out if you sold today.' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses a sale with no share count and price, saving nothing: it is never worked out from an amount and a quote', async () => {
    const res = await send(POST, { side: 'sell', symbol: 'NVDA', notional: 500 });
    expect(res).toMatchObject({ ok: false, status: 400, error: 'A sale needs the shares you sold and the price of each, so nothing was logged.' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses a day in the future, saving nothing', async () => {
    const res = await sell({ tradedOn: '2999-01-01', timezone: 'UTC' });
    expect(res).toMatchObject({ ok: false, status: 400, error: 'A trade cannot be dated in the future.' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses anything that is neither a buy nor a sale', async () => {
    const res = await send(POST, { side: 'short', symbol: 'NVDA', shares: 4, price: 180 });
    expect(res).toMatchObject({ ok: false, status: 400 });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("passes on the database's own words for a sale it refuses, such as more than is held", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'P0001', message: 'You hold 3 NVDA, so you cannot sell 4.' } });
    expect(await sell()).toMatchObject({ ok: false, status: 400, error: 'You hold 3 NVDA, so you cannot sell 4.' });
  });

  it('says a sale cannot be logged yet when the database has no sale function, and that nothing was saved', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.log_sell_trade' } });
    const res = await sell();
    expect(res).toMatchObject({ ok: false, status: 400, code: 'sale_not_ready' });
    expect(res.error).toBe("Lyra can't log a sale yet, so nothing was saved: you can change or remove the holding in Portfolio.");
  });

  it('says to check the trade log when the answer was lost on the way back', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: '', message: 'fetch failed' } });
    expect(await sell()).toMatchObject({ ok: false, status: 503, error: 'Lyra could not confirm this was logged, so check your trade log before you try again.' });
  });

  it("never shows the database's own words for a failure it did not write for the reader", async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: null, error: { code: '23514', message: 'new row violates check constraint "user_trade_logs_side_check"' } });
    expect((await sell()).error).toBe('Lyra could not log this sale, so nothing was saved and your holding and cash are as they were.');
    logged.mockRestore();
  });
});

describe('a sale and a share split', () => {
  const SPLIT = { date: '2026-09-10', factor: 10, label: '10-for-1' };
  const refused = async (body: Record<string, unknown> = {}) => {
    const res = await sell({ tradedOn: '2026-12-01', timezone: 'UTC', ...body });
    expect(rpc).not.toHaveBeenCalled();
    expect(res).toMatchObject({ ok: false, status: 400 });
    return res;
  };

  it('refuses a sale off a holding saved from before a split, where the stored count is not the one on screen', async () => {
    // Bought in June at 1,500 a share, split 10-for-1 in September: 10 stored, 100 shown.
    book.lots = [{ quantity: 10, average_buy_price: 1500, purchase_date: '2026-06-01' }];
    book.history = { splits: [SPLIT], dividends: [], closes: { '2026-06-01': 150 } };
    const res = await refused({ shares: 50 });
    expect(res.code).toBe('sale_across_split');
    expect(res.error).toContain("NVDA had a 10-for-1 share split on");
    expect(res.error).toContain("so nothing was logged: change the holding in Portfolio.");
  });

  it('refuses when Lyra cannot tell which side of the split the holding is on', async () => {
    book.lots = [{ quantity: 10, average_buy_price: 700, purchase_date: '2026-06-01' }];
    book.history = { splits: [SPLIT], dividends: [], closes: { '2026-06-01': 150 } };
    expect((await refused()).code).toBe('sale_across_split');
  });

  it('refuses a sale dated before a split, though the holding itself is in today\'s shares', async () => {
    book.lots = [{ quantity: 100, average_buy_price: 150, purchase_date: '2026-06-01' }];
    book.history = { splits: [SPLIT], dividends: [], closes: { '2026-06-01': 150 } };
    expect((await refused({ tradedOn: '2026-08-01' })).code).toBe('sale_across_split');
  });

  it('refuses, and says to try again, when the split history could not be read', async () => {
    book.history = null;
    expect((await refused()).error).toBe('Lyra could not check NVDA for share splits right now, so this sale was not logged: try again in a minute.');
    book.history = { splits: [], dividends: [], closes: {}, splitsKnown: false };
    expect((await refused()).error).toContain('could not check NVDA for share splits');
  });

  it('lets a sale through when the holding is already in today\'s shares and the sale is after the split', async () => {
    book.lots = [{ quantity: 100, average_buy_price: 150, purchase_date: '2026-06-01' }];
    book.history = { splits: [SPLIT], dividends: [], closes: { '2026-06-01': 150 } };
    expect((await sell({ tradedOn: '2026-12-01', timezone: 'UTC' })).ok).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('leaves a name not held, or held in two lots, to the database, which refuses it in its own words', async () => {
    book.lots = [];
    await sell();
    book.lots = [{ quantity: 1, average_buy_price: 10, purchase_date: null }, { quantity: 2, average_buy_price: 11, purchase_date: null }];
    await sell();
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(['log_sell_trade', 'log_sell_trade']);
  });
});

describe('DELETE /api/trades', () => {
  it("undoes a sale with the sale's own undo", async () => {
    expect((await send(DELETE, { id: 'log-9' })).ok).toBe(true);
    expect(rpc.mock.calls[0]).toEqual(['undo_sell_trade', { p_log_id: 'log-9' }]);
  });

  it('undoes a buy, or a row it cannot read, with the buy undo as before', async () => {
    stored.side = 'buy';
    await send(DELETE, { id: 'log-1' });
    stored.side = undefined;
    await send(DELETE, { id: 'log-2' });
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(['undo_trade_log', 'undo_trade_log']);
  });
});

describe('limits on the trade log route', () => {
  it('lets one person log or undo thirty times a minute, then changes nothing and says when to try again', async () => {
    for (let i = 0; i < 30; i += 1) expect((await sell()).ok).toBe(true);
    rpc.mockClear();
    const over = await raw(POST, { side: 'sell', symbol: 'NVDA', shares: 4, price: 180.5 });
    expect(over.status).toBe(429);
    expect(Number(over.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(((await over.json()) as Reply).code).toBe('too_many');
    expect((await send(DELETE, { id: 'log-9' })).status).toBe(429);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses a body bigger than one trade could be, and one that is not a trade at all, saving nothing', async () => {
    expect((await sell({ rawText: 'x'.repeat(20_000) })).status).toBe(413);
    expect((await raw(POST, 'sell everything')).status).toBe(400);
    expect((await raw(DELETE, null)).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('keeps no more than 2,000 characters of the typed sentence and 40 of where it came from', async () => {
    await sell({ rawText: 'sold '.repeat(600), source: 's'.repeat(90) });
    const args = rpc.mock.calls[0][1] as { p_raw_text: string; p_source: string };
    expect(args.p_raw_text).toHaveLength(2000);
    expect(args.p_source).toBe('s'.repeat(40));
    rpc.mockClear();
    await sell({ source: { not: 'text' } });
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_raw_text: null, p_source: 'chat' });
  });
});
