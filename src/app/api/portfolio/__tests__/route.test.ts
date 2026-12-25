/** Portfolio writes: save the canonical symbol, and never wipe a book to save nothing. */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const inserted: Array<Record<string, unknown>> = [];
const updates: unknown[] = [];
const ensureTickerExists = vi.fn();

type Filter = [op: 'eq' | 'in', column: string, value: unknown];
/** Every read and switch-off the route made, with the filters it used. */
const queries: Array<{ kind: 'select' | 'update'; filters: Filter[] }> = [];
/** The active rows the book holds: one per lot, so a ticker bought twice is there twice. */
let activeRows: Array<{ symbol: string }> = [];
/**
 * Migration 098's add_holdings_if_absent: 'missing' is a database it has not been applied to (the
 * route falls back to its read then insert), 'installed' behaves as the function does, 'failing'
 * is any other database error.
 */
let rpcMode: 'missing' | 'installed' | 'failing' = 'missing';
const rpcCalls: Array<{ name: string; args: { p_holdings: Array<Record<string, unknown>> } }> = [];

interface Query extends PromiseLike<{ data: Array<{ symbol: string }>; error: null }> {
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
    rpc: async (name: string, args: { p_holdings: Array<Record<string, unknown>> }) => {
      rpcCalls.push({ name, args });
      if (rpcMode === 'missing') {
        return { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.add_holdings_if_absent(p_holdings) in the schema cache' } };
      }
      if (rpcMode === 'failing') return { data: null, error: { code: '22023', message: 'every holding needs a symbol' } };
      const held = new Set(activeRows.map((row) => row.symbol));
      const fresh = args.p_holdings.filter((row) => !held.has(String(row.symbol)));
      inserted.push(...fresh.map((row) => ({ ...row, user_id: 'u1', is_active: true })));
      activeRows = [...activeRows, ...fresh.map((row) => ({ symbol: String(row.symbol) }))];
      const sent = args.p_holdings.map((row) => String(row.symbol));
      return {
        data: {
          added: Array.from(new Set(fresh.map((row) => String(row.symbol)))).sort(),
          already_held: Array.from(new Set(sent.filter((symbol) => held.has(symbol)))).sort(),
          inserted: fresh.length,
        },
        error: null,
      };
    },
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

import { GET, POST, PUT } from '@/app/api/portfolio/route';

const request = (method: string, body: unknown) =>
  new NextRequest('http://localhost/api/portfolio', { method, body: JSON.stringify(body) });

beforeEach(() => {
  inserted.length = 0;
  updates.length = 0;
  queries.length = 0;
  activeRows = [];
  rpcMode = 'missing';
  rpcCalls.length = 0;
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

  it('PUT keeps a holding with no cost when the price is null, empty or left out, and never stores 0', async () => {
    const res = await PUT(
      request('PUT', {
        holdings: [
          { symbol: 'aaa', quantity: 3, averageBuyPrice: null },
          { symbol: 'bbb', quantity: 4, averageBuyPrice: '' },
          { symbol: 'ccc', quantity: 5 },
        ],
      }),
    );
    expect(await res.json()).toMatchObject({ ok: true, inserted: 3, skipped: [] });
    expect(inserted.map((row) => [row.quantity, row.average_buy_price])).toEqual([[3, null], [4, null], [5, null]]);
  });

  it('PUT still skips and names a price of 0 or a word, and saves the rest', async () => {
    ensureTickerExists.mockImplementation(async (symbol: string) => ({ ok: true, symbol }));
    const res = await PUT(
      request('PUT', {
        holdings: [
          { symbol: 'FREE', quantity: 3, averageBuyPrice: 0 },
          { symbol: 'TYPO', quantity: 3, averageBuyPrice: 'abc' },
          { symbol: 'GOOD', quantity: 2, averageBuyPrice: 10 },
        ],
      }),
    );
    expect(await res.json()).toMatchObject({ ok: true, inserted: 1, skipped: ['FREE', 'TYPO'], added: ['GOOD'] });
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({ symbol: 'GOOD', average_buy_price: 10 });
  });

  it('POST still refuses a price of 0 or a word: that is a free position or a typo, not "no cost"', async () => {
    expect((await POST(request('POST', { symbol: 'cba', quantity: 3, averageBuyPrice: 0 }))).status).toBe(400);
    expect((await POST(request('POST', { symbol: 'cba', quantity: 3, averageBuyPrice: 'abc' }))).status).toBe(400);
    expect(inserted).toEqual([]);
  });
});

// Board row 494: setup run a second time with one holding typed used to switch off every other holding.
// It then switched off every lot of a typed ticker and put one row in their place, which lost the
// cost basis of a second lot. It now only adds.
describe('PUT /api/portfolio only adds to the book', () => {
  it('leaves both lots of a ticker already held exactly as they are, and names it back', async () => {
    activeRows = [{ symbol: 'CBA.AX' }, { symbol: 'CBA.AX' }];
    const res = await PUT(request('PUT', { holdings: [{ symbol: 'cba', quantity: 5, averageBuyPrice: 100 }] }));
    expect(await res.json()).toMatchObject({ ok: true, inserted: 0, added: [], alreadyHeld: ['CBA'] });

    // Nothing is switched off and nothing is put in its place.
    expect(updates).toEqual([]);
    expect(queries.filter((q) => q.kind === 'update')).toEqual([]);
    expect(inserted).toEqual([]);
    const read = queries.find((q) => q.kind === 'select')!;
    expect(read.filters).toContainEqual(['in', 'symbol', ['CBA.AX']]);
    expect(read.filters).toContainEqual(['eq', 'is_active', true]);
  });

  it('adds the new ticker and leaves the held one alone when both are sent', async () => {
    ensureTickerExists.mockImplementation(async (symbol: string) => ({ ok: true, symbol: symbol === 'CBA' ? 'CBA.AX' : symbol }));
    activeRows = [{ symbol: 'CBA.AX' }, { symbol: 'CBA.AX' }];
    const res = await PUT(
      request('PUT', {
        holdings: [
          { symbol: 'cba', quantity: 5, averageBuyPrice: 100 },
          { symbol: 'nvda', quantity: 2, averageBuyPrice: 120 },
        ],
      }),
    );
    expect(await res.json()).toMatchObject({ ok: true, inserted: 1, added: ['NVDA'], alreadyHeld: ['CBA'] });
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({ symbol: 'NVDA', quantity: 2, average_buy_price: 120, is_active: true });
    expect(updates).toEqual([]);
  });

  it('adds a ticker that is new to the book', async () => {
    const res = await PUT(request('PUT', { holdings: [{ symbol: 'cba', quantity: 5, averageBuyPrice: 100 }] }));
    expect(await res.json()).toMatchObject({ ok: true, inserted: 1, added: ['CBA'], alreadyHeld: [] });
    expect(updates).toEqual([]);
  });

  it('an empty list changes nothing', async () => {
    const res = await PUT(request('PUT', { holdings: [] }));
    expect(await res.json()).toMatchObject({ ok: true, inserted: 0, added: [], alreadyHeld: [] });
    expect(updates).toEqual([]);
    expect(inserted).toEqual([]);
    expect(queries).toEqual([]);
  });
});

// Migration 098: setup's check and insert are one call under a per-account lock, so two runs at the
// same moment cannot both add a ticker. The lock itself is proven against Postgres by
// scripts/add-holdings-if-absent.sql in migrate-from-zero; these tests hold the route's side.
describe('PUT /api/portfolio with add_holdings_if_absent (migration 098)', () => {
  it('sends the resolved rows in one call, makes no read or insert of its own, and names results as typed', async () => {
    rpcMode = 'installed';
    ensureTickerExists.mockImplementation(async (symbol: string) => ({ ok: true, symbol: symbol === 'CBA' ? 'CBA.AX' : symbol }));
    activeRows = [{ symbol: 'CBA.AX' }];
    const res = await PUT(
      request('PUT', {
        holdings: [
          { symbol: 'cba', quantity: 5, averageBuyPrice: 100 },
          { symbol: 'nvda', quantity: 2, averageBuyPrice: null, purchaseDate: '2026-12-01', brokerageFee: 9.5, notes: 'first lot' },
        ],
      }),
    );
    expect(await res.json()).toMatchObject({ ok: true, inserted: 1, skipped: [], added: ['NVDA'], alreadyHeld: ['CBA'] });
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0].name).toBe('add_holdings_if_absent');
    expect(rpcCalls[0].args.p_holdings).toEqual([
      { symbol: 'CBA.AX', quantity: 5, average_buy_price: 100, brokerage_fee: 0, purchase_date: null, notes: null },
      { symbol: 'NVDA', quantity: 2, average_buy_price: null, brokerage_fee: 9.5, purchase_date: '2026-12-01', notes: 'first lot' },
    ]);
    // No user id is sent: the function acts only for the signed-in user.
    expect(rpcCalls[0].args.p_holdings.every((row) => !('user_id' in row))).toBe(true);
    expect(queries).toEqual([]);
  });

  it('a second run with the same new ticker adds nothing and names it as already held', async () => {
    rpcMode = 'installed';
    const body = { holdings: [{ symbol: 'cba', quantity: 5, averageBuyPrice: 100 }] };
    expect(await (await PUT(request('PUT', body))).json()).toMatchObject({ ok: true, inserted: 1, added: ['CBA'], alreadyHeld: [] });
    expect(await (await PUT(request('PUT', body))).json()).toMatchObject({ ok: true, inserted: 0, added: [], alreadyHeld: ['CBA'] });
    expect(inserted).toHaveLength(1);
  });

  it('when the function is not installed it logs a warning and saves the old way', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = await PUT(request('PUT', { holdings: [{ symbol: 'cba', quantity: 5, averageBuyPrice: 100 }] }));
    expect(await res.json()).toMatchObject({ ok: true, inserted: 1, added: ['CBA'], alreadyHeld: [] });
    expect(rpcCalls).toHaveLength(1);
    expect(inserted).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(warn.mock.calls[0][0]))).toMatchObject({ at: 'portfolio.put', event: 'add_holdings_if_absent_missing', fallback: 'read_then_insert' });
    warn.mockRestore();
  });

  it('any other database error changes nothing and is not retried the old way', async () => {
    rpcMode = 'failing';
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = await PUT(request('PUT', { holdings: [{ symbol: 'cba', quantity: 5, averageBuyPrice: 100 }] }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: 'Lyra could not save the new holdings, so check your portfolio before you try again.' });
    expect(inserted).toEqual([]);
    expect(queries).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('an empty list does not call the database at all', async () => {
    rpcMode = 'installed';
    await PUT(request('PUT', { holdings: [] }));
    expect(rpcCalls).toEqual([]);
  });
});

describe('GET /api/portfolio', () => {
  it('names each held ticker once, however many lots it has', async () => {
    activeRows = [{ symbol: 'CBA.AX' }, { symbol: 'CBA.AX' }, { symbol: 'NVDA' }];
    expect(await (await GET()).json()).toEqual({ ok: true, held: ['CBA.AX', 'NVDA'] });
    expect(queries[0].filters).toContainEqual(['eq', 'is_active', true]);
    expect(queries[0].filters).toContainEqual(['eq', 'user_id', 'u1']);
  });
});
