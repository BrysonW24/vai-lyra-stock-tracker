import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let lots: Record<string, unknown>[];
let writes: Record<string, unknown>[];

vi.mock('@/lib/supabase/ticker', () => ({ ensureTickerExists: async (symbol: string) => ({ ok: true, symbol }) }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({
      select: () => ({ eq: async () => ({ data: lots, error: null }) }),
      update: (patch: Record<string, unknown>) => {
        writes.push(patch);
        return { eq: () => ({ eq: async () => ({ error: null }) }) };
      },
    }),
  }),
}));

import { POST } from '@/app/api/portfolio/import/route';

const save = async (ifHeld = 'replace') => {
  const body = { ifHeld, holdings: [{ symbol: 'NVDA', quantity: 12, averageBuyPrice: null, brokerageFee: 0 }] };
  const response = await POST(new NextRequest('http://localhost/api/portfolio/import', { method: 'POST', body: JSON.stringify(body) }));
  return (await response.json()) as { ok: boolean };
};
const lot = (price: number | null) => ({ id: 'a1', symbol: 'NVDA', average_buy_price: price, purchase_date: null, is_active: true });

beforeEach(() => {
  writes = [];
});

describe('saving a holding with no cost', () => {
  it('keeps the cost as none saved', async () => {
    lots = [lot(null)];
    expect((await save()).ok).toBe(true);
    expect(writes).toEqual([{ quantity: 12, average_buy_price: null, brokerage_fee: 0, purchase_date: null, is_active: true }]);
  });

  it('writes a stored 0 back as 0, for a column that takes no null', async () => {
    lots = [lot(0)];
    expect((await save()).ok).toBe(true);
    expect(writes).toEqual([expect.objectContaining({ quantity: 12, average_buy_price: 0 })]);
  });

  it('never wipes a saved cost or adds a holding without one', async () => {
    lots = [lot(100)];
    expect((await save()).ok).toBe(false);
    lots = [];
    expect((await save()).ok).toBe(false);
    lots = [lot(null)];
    expect((await save('skip')).ok).toBe(false);
    expect(writes).toEqual([]);
  });
});
