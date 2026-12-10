/** Portfolio writes: save the canonical symbol, and never wipe a book to save nothing. */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const inserted: Array<Record<string, unknown>> = [];
const updates: unknown[] = [];
const ensureTickerExists = vi.fn();

type Filter = [op: 'eq' | 'in', column: string, value: unknown];
/** Every read and switch-off the route made, with the filters it used. */
const queries: Array<{ kind: 'select' | 'update'; filters: Filter[] }> = [];
/** The active rows the book holds for the listed tickers. */
let activeRows: Array<{ id: string }> = [{ id: 'old' }];

interface Query extends PromiseLike<{ data: Array<{ id: string }>; error: null }> {
  eq(column: string, value: unknown): Query;
  in(column: string, value: unknown): Query;
}
function query(kind: 'select' | 'update'): Query {
  const filters: Filter[] = [];
  queries.push({ kind, filters });
  const self: Query = {
    eq: (column, value) => (filters.push(['eq', column, value]), self),
    in: (column, value) => (filters.push(['in', column, value]), self),
    then: (resolve, reject) => Promise.resolve({ data: activeRows, error: null }).then(resolve, reject),
  };
  return self;
}

vi.mock('@/lib/supabase/ticker', () => ({ ensureTickerExists: (symbol: string) => ensureTickerExists(symbol) }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({
      select: () => query('select'),
      update: (patch: unknown) => {
        updates.push(patch);
        return query('update');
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
  queries.length = 0;
  activeRows = [{ id: 'old' }];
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

// Board row 494: setup run a second time with one holding typed used to switch off every other holding.
describe('PUT /api/portfolio adds and updates, and never clears the book', () => {
  it('switches off only the rows for the tickers it was given', async () => {
    const res = await PUT(request('PUT', { holdings: [{ symbol: 'cba', quantity: 5, averageBuyPrice: 100 }] }));
    expect(await res.json()).toMatchObject({ ok: true, inserted: 1, updated: 1 });

    const read = queries.find((q) => q.kind === 'select')!;
    expect(read.filters).toContainEqual(['in', 'symbol', ['CBA.AX']]);
    const switchedOff = queries.find((q) => q.kind === 'update')!;
    expect(updates).toEqual([{ is_active: false }]);
    // By the ids of those rows, never "every active row for this user".
    expect(switchedOff.filters).toContainEqual(['in', 'id', ['old']]);
    expect(switchedOff.filters).not.toContainEqual(['eq', 'is_active', true]);
  });

  it('switches nothing off when the ticker is new to the book', async () => {
    activeRows = [];
    const res = await PUT(request('PUT', { holdings: [{ symbol: 'cba', quantity: 5, averageBuyPrice: 100 }] }));
    expect(await res.json()).toMatchObject({ ok: true, inserted: 1, updated: 0 });
    expect(updates).toEqual([]);
  });

  it('an empty list changes nothing', async () => {
    const res = await PUT(request('PUT', { holdings: [] }));
    expect(await res.json()).toMatchObject({ ok: true, inserted: 0, updated: 0 });
    expect(updates).toEqual([]);
    expect(inserted).toEqual([]);
    expect(queries).toEqual([]);
  });
});

