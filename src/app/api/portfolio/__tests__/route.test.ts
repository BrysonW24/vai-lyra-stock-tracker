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
});
