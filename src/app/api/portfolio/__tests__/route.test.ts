/** Portfolio writes: save the canonical symbol, and never wipe a book to save nothing. */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const inserted: Array<Record<string, unknown>> = [];
const updates: unknown[] = [];
const ensureTickerExists = vi.fn();

vi.mock('@/lib/supabase/ticker', () => ({ ensureTickerExists: (symbol: string) => ensureTickerExists(symbol) }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({
      select: () => ({ eq: () => ({ eq: async () => ({ data: [{ id: 'old' }] }) }) }),
      update: (patch: unknown) => {
        updates.push(patch);
        return { eq: () => ({ eq: async () => ({ error: null }) }) };
      },
      insert: (rows: Array<Record<string, unknown>>) => {
        inserted.push(...rows);
        const done = { data: rows, error: null };
        return { select: () => Object.assign(Promise.resolve(done), { single: async () => ({ data: rows[0], error: null }) }) };
      },
    }),
  }),
}));

import { POST, PUT } from '@/app/api/portfolio/route';

const request = (method: string, body: unknown) =>
  new NextRequest('http://localhost/api/portfolio', { method, body: JSON.stringify(body) });

beforeEach(() => {
  inserted.length = 0;
  updates.length = 0;
  ensureTickerExists.mockReset().mockResolvedValue({ ok: true, symbol: 'CBA.AX' });
});

describe('portfolio route symbols', () => {
  it('POST stores the registered symbol, not the typed one', async () => {
    await POST(request('POST', { symbol: 'cba', quantity: 1, averageBuyPrice: 100 }));
    expect(inserted[0]).toMatchObject({ symbol: 'CBA.AX' });
  });

  it('PUT stores the registered symbol', async () => {
    const res = await PUT(request('PUT', { holdings: [{ symbol: 'cba', quantity: 1, averageBuyPrice: 100 }] }));
    expect(inserted[0]).toMatchObject({ symbol: 'CBA.AX' });
    expect(await res.json()).toMatchObject({ ok: true, inserted: 1, skipped: [] });
  });

  it('PUT leaves the existing book alone when no submitted holding can be saved', async () => {
    ensureTickerExists.mockResolvedValue({ ok: false, error: 'No market data' });
    const res = await PUT(request('PUT', { holdings: [{ symbol: 'ZZZZ', quantity: 1, averageBuyPrice: 1 }] }));
    expect(await res.json()).toMatchObject({ ok: false, skipped: ['ZZZZ'] });
    expect(res.status).toBe(400);
    expect(updates).toEqual([]);
  });

  it('POST keeps a holding with no cost when the price is left empty or null (row 502)', async () => {
    expect((await POST(request('POST', { symbol: 'cba', quantity: 3, averageBuyPrice: '' }))).status).toBe(200);
    expect((await POST(request('POST', { symbol: 'cba', quantity: 3, averageBuyPrice: null }))).status).toBe(200);
    expect(inserted).toHaveLength(2);
    expect(inserted.every((row) => row.average_buy_price === null && row.quantity === 3)).toBe(true);
  });

  it('POST still refuses a price of 0 or a word: that is a free position or a typo, not "no cost"', async () => {
    expect((await POST(request('POST', { symbol: 'cba', quantity: 3, averageBuyPrice: 0 }))).status).toBe(400);
    expect((await POST(request('POST', { symbol: 'cba', quantity: 3, averageBuyPrice: 'abc' }))).status).toBe(400);
    expect(inserted).toEqual([]);
  });
});
