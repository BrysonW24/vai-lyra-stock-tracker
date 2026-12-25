/** A sale the reader says they made reaches the database as typed, with its own undo. Nothing here places an order. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

type Answer = { data: Record<string, unknown> | null; error: { message: string; code: string } | null };
const rpc = vi.hoisted(() => vi.fn(async (_name: string, _args: Record<string, unknown>): Promise<Answer> => ({ data: { id: 'log-9', side: 'sell' }, error: null })));
/** The row DELETE reads to tell a sale from a buy. */
const stored = vi.hoisted(() => ({ side: 'sell' as string | undefined }));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === 'user_trade_logs' ? (stored.side ? { side: stored.side } : null) : { symbol: 'NVDA', base_currency: 'USD' } }) }) }),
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

import { DELETE, POST } from '../route';

type Reply = { ok: boolean; error?: string; code?: string; data?: Record<string, unknown> };
const send = async (call: typeof POST, body: Record<string, unknown>) => {
  const res = await call({ json: async () => body } as unknown as NextRequest);
  return { status: res.status, ...((await res.json()) as Reply) };
};
const sell = (body: Record<string, unknown> = {}) => send(POST, { side: 'sell', symbol: 'NVDA', shares: 4, price: 180.5, ...body });

beforeEach(() => {
  rpc.mockClear();
  stored.side = 'sell';
});

describe('POST /api/trades with a sale', () => {
  it('sends the typed count and price to the sale function, and never to the buy', async () => {
    const res = await sell({ fee: 9.5, tradedOn: '2026-12-01', timezone: 'UTC', source: 'chat' });
    expect(res.ok).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0]).toEqual(['log_sell_trade', { p_symbol: 'NVDA', p_quantity: 4, p_fill_price: 180.5, p_source: 'chat', p_raw_text: null, p_currency: 'USD', p_fee: 9.5, p_traded_on: '2026-12-01' }]);
  });

  it('leaves out a fee and a day that were not typed', async () => {
    await sell();
    expect(rpc.mock.calls[0][1]).toEqual({ p_symbol: 'NVDA', p_quantity: 4, p_fill_price: 180.5, p_source: 'chat', p_raw_text: null, p_currency: 'USD' });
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
    expect(res.error).toBe("Lyra can't log a sale yet, so nothing was saved. You can change or remove the holding in Portfolio.");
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
