/** A typed share count and price reach the trade log as typed. Without them the quote prices the fill. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const rpc = vi.hoisted(() => vi.fn(async (_name: string, _args: Record<string, unknown>) => ({ data: { id: 'log-1' }, error: null })));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { symbol: 'NVDA' } }) }) }) }),
    rpc,
  }),
  createSupabaseServiceClient: () => null,
}));
vi.mock('@/lib/market/quote', () => {
  const quote = async () => ({ valid: true, symbol: 'NVDA', price: 200, currency: 'USD' });
  return { lookupMarketQuote: quote, lookupMarketQuoteUncached: quote };
});
vi.mock('@/lib/messaging/next-step', () => ({ countTradeAfterMessage: async () => {} }));

import { POST } from '../route';

const post = async (body: Record<string, unknown>) =>
  (await (await POST({ json: async () => ({ side: 'buy', symbol: 'NVDA', ...body }) } as unknown as NextRequest)).json()) as { ok: boolean };

describe('POST /api/trades', () => {
  beforeEach(() => rpc.mockClear());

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
});
