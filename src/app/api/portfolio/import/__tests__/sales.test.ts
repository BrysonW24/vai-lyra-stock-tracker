/** An import keeps the sales it matched, once each, and nothing that goes wrong with them touches the holdings. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ holdings: [] as Record<string, unknown>[], sold: [] as Record<string, unknown>[], fail: {} as Record<string, unknown>, asked: [] as unknown[] }));

vi.mock('@/lib/supabase/ticker', () => ({ ensureTickerExists: async (symbol: string) => ({ ok: true, symbol: symbol === 'ZZR' ? 'ZZR.AX' : symbol }) }));
vi.mock('@/lib/supabase/server', () => {
  /** Enough of the client for `sold_lots`, with the table's own two unique rules, refusing a whole insert as Postgres does. */
  const key = (row: Row) => JSON.stringify([row.trade_number ?? row.fingerprint, row.trade_number !== null, row.piece]);
  const sold = () => {
    const tests: ((row: Row) => boolean)[] = [];
    let act = () => ({ data: db.sold.filter((row) => tests.every((test) => test(row))), error: db.fail.select ?? null }) as { data: unknown; error: unknown };
    const query = {
      select: () => query,
      eq: (column: string, value: unknown) => (db.asked.push(value), tests.push((row) => row[column] === value), query),
      is: (column: string, value: unknown) => (tests.push((row) => (row[column] ?? null) === value), query),
      in: (column: string, values: unknown[]) => (db.asked.push(...values), tests.push((row) => values.includes(row[column])), query),
      order: () => query,
      range: (from: number, to: number) => {
        const all = act();
        return Promise.resolve({ ...all, data: all.error ? null : (all.data as Row[]).slice(from, to + 1) });
      },
      update: (patch: Row) => {
        act = () => {
          if (!db.fail.update) for (const row of db.sold) if (tests.every((test) => test(row))) Object.assign(row, patch);
          return { data: null, error: db.fail.update ?? null };
        };
        return query;
      },
      insert: async (rows: Row[]) => {
        const live = new Set(db.sold.filter((row) => !row.undone_at).map(key));
        if (db.fail.insert || rows.some((row) => live.has(key(row)))) return { error: db.fail.insert ?? { code: '23505' } };
        db.sold.push(...rows.map((row, i) => ({ id: `s${db.sold.length + i}`, undone_at: null, ...row })));
        return { error: null };
      },
      then: (done: (value: unknown) => unknown) => Promise.resolve(act()).then(done),
    };
    return query;
  };
  const holdings = {
    select: () => ({ eq: async () => ({ data: db.holdings, error: null }) }),
    insert: (row: Row) => ({ select: () => ({ single: async () => (db.holdings.push({ id: `h${db.holdings.length}`, ...row }), { data: db.holdings.at(-1), error: null }) }) }),
  };
  return { createSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) }, from: (table: string) => (table === 'sold_lots' ? sold() : holdings) }) };
});

import { BOOK_SAVE_BYTES } from '@/lib/api/body';
import { MAX_IMPORT_ROWS, parseBrokerCsv } from '@/lib/portfolio-import/parse';
import { MAX_SOLD_LOTS, soldLots, type FileSale } from '@/lib/true-return/sold-lots';
import { POST } from '../route';

const lot = { symbol: 'ZZA.AX', quantity: 5, averageBuyPrice: 120, brokerageFee: 5, purchaseDate: '2026-03-05' };
const sale = (over: Partial<FileSale> = {}): FileSale => ({
  symbol: 'ZZA.AX', currency: 'AUD', soldOn: '2026-05-04', shares: 10, price: 150, fee: 10, tradeNumber: null,
  pieces: [{ shares: 10, boughtOn: '2025-02-03', cost: 1010 }], ...over,
});
const earlier = sale({ pieces: [{ shares: 10, boughtOn: '2023-02-03', cost: 800 }] });
const send = async (sales: unknown, holdings: unknown[] = [lot]) =>
  (await POST(new Request('http://x/api/portfolio/import', { method: 'POST', body: JSON.stringify({ holdings, sales }) }) as never)).json();
const live = () => db.sold.filter((row) => !row.undone_at);

beforeEach(() => Object.assign(db, { holdings: [], sold: [], fail: {}, asked: [] }));

describe('POST /api/portfolio/import with sales', () => {
  it('keeps a sale as the reader\'s own, and counts the file sent again once', async () => {
    expect(await send(soldLots([sale()]))).toMatchObject({ ok: true, added: 1, sales: { added: 1, already: 0, lost: [] } });
    expect(await send(soldLots([sale()]))).toMatchObject({ ok: true, held: ['ZZA.AX'], sales: { added: 0, already: 1, lost: [] } });
    expect(db.sold).toMatchObject([{ user_id: 'u1', symbol: 'ZZA.AX', currency: 'AUD', quantity: 10, bought_on: '2025-02-03', cost: 1010, sold_on: '2026-05-04', proceeds: 1490, source: 'import', trade_number: null, piece: 1 }]);
  });

  it.each([
    ['its rows move', (rows: string[]) => [...rows].reverse()],
    ['its prices are rounded', (rows: string[]) => rows.map((row) => row.replace(/\d+\.\d+$/, (price) => Number(price).toFixed(2)))],
    ['both, and a new sale is added', (rows: string[]) => [...rows.map((row) => row.replace(/\d+\.\d+$/, (price) => Number(price).toFixed(2))).reverse(), 'ZZA.AX,2026-06-01,Sell,1,160']],
  ])('saves no sale twice when the same file comes again and %s', async (what, change) => {
    const rows = ['ZZA.AX,2025-02-03,Buy,10,100.1234', 'ZZA.AX,2025-03-05,Buy,20,120.5678', 'ZZA.AX,2026-05-04,Sell,9,150.1234', 'ZZA.AX,2026-05-04,Sell,4,151.4567', 'ZZA.AX,2026-05-04,Sell,4,151.4567'];
    const sales = (lines: string[]) => {
      const read = parseBrokerCsv(['Symbol,Trade Date,Side,Quantity,Price', ...lines].join('\n'));
      if (!read.ok) throw new Error(read.error);
      expect(read.sales.every(({ tradeNumber }) => tradeNumber === null)).toBe(true);
      return soldLots(read.sales);
    };
    expect((await send(sales(rows))).sales).toMatchObject({ added: 3, already: 0, lost: [] });
    const fresh = what.includes('new sale') ? 1 : 0;
    for (const added of [fresh, 0]) expect((await send(sales(change(rows)))).sales).toMatchObject({ added, already: 3 + fresh - added, lost: [] });
    expect(live().reduce((sum, row) => sum + Number(row.quantity), 0)).toBeCloseTo(17 + fresh, 6);
  });

  it('takes the biggest real file, every holding and every sale it may hold, inside the size limit', async () => {
    const code = (n: number) => `LONGCODE${String(n).padStart(3, '0')}`;
    const many = <T,>(count: number, make: (n: number) => T) => Array.from({ length: count }, (_, n) => make(n));
    const sales = soldLots(many(MAX_SOLD_LOTS, (n) => sale({
      symbol: code(n % MAX_IMPORT_ROWS), shares: 123456.123456, price: 98765.4321, fee: 19.95, tradeNumber: `commsec:${100000000000 + n}`,
      pieces: [{ shares: 123456.123456, boughtOn: '2025-02-03', cost: 12193254061.123456 }],
    })));
    expect(sales).toHaveLength(MAX_SOLD_LOTS);
    const holdings = many(MAX_IMPORT_ROWS, (n) => ({ ...lot, symbol: code(n), quantity: 123456.123456, averageBuyPrice: 98765.4321 }));
    expect(new TextEncoder().encode(JSON.stringify({ holdings, sales, replace: many(MAX_IMPORT_ROWS, code) })).byteLength).toBeLessThan(BOOK_SAVE_BYTES * 0.9);
    expect(await send(sales)).toMatchObject({ ok: true, sales: { added: MAX_SOLD_LOTS, already: 0, lost: [] } });
  });

  it('saves the sales of a file with no holding left, and still refuses a request with nothing in it', async () => {
    expect(await send(soldLots([sale()]), [])).toMatchObject({ ok: true, added: 0, held: [], failed: [], sales: { added: 1, lost: [] } });
    expect(db.holdings).toEqual([]);
    expect(live()).toHaveLength(1);
    expect(await send([], [])).toMatchObject({ ok: false });
  });

  it('keeps a sale with no purchase as one whole row, once, and a piece of one not at all', async () => {
    const bare = soldLots([], [sale({ pieces: [] })]);
    expect((await send(bare)).sales).toEqual({ added: 1, already: 0, noPurchase: ['ZZA.AX'], lost: [] });
    expect(db.sold).toMatchObject([{ user_id: 'u1', symbol: 'ZZA.AX', quantity: 10, bought_on: null, cost: null, sold_on: '2026-05-04', proceeds: 1490, source: 'import', piece: 1 }]);
    expect((await send(bare)).sales).toEqual({ added: 0, already: 1, noPurchase: ['ZZA.AX'], lost: [] });
    expect(db.sold).toHaveLength(1);
    const [row] = soldLots([sale({ symbol: 'ZZB.AX' })]);
    expect((await send([{ ...row, cost: null }, { ...row, boughtOn: null, cost: null, piece: 2 }])).sales).toEqual({ added: 0, already: 0, lost: ['ZZB.AX'] });
    expect(db.sold).toHaveLength(1);
  });

  it('puts the purchase in the place of a sale kept with none, and removes nothing', async () => {
    await send(soldLots([], [sale({ pieces: [] })]));
    expect((await send(soldLots([sale()]))).sales).toEqual({ added: 0, already: 1, lost: [] });
    expect(db.sold).toHaveLength(2);
    expect(db.sold.filter((row) => !row.undone_at)).toMatchObject([{ bought_on: '2025-02-03', cost: 1010 }]);
    // The short file again: the purchase stays, and the answer names no sale as having none.
    expect((await send(soldLots([], [sale({ pieces: [] })]))).sales).toEqual({ added: 0, already: 1, lost: [] });
    expect(db.sold).toHaveLength(2);
  });

  it('never asks the database by a share name, which would be in the address of the request', async () => {
    await send(soldLots([sale()], [sale({ symbol: 'ZZB.AX', pieces: [] })]));
    await send(soldLots([earlier], [sale({ symbol: 'ZZB.AX', pieces: [] })]));
    expect(db.asked.length).toBeGreaterThan(0);
    expect(db.asked.filter((value) => typeof value === 'string' && /^ZZ/.test(value))).toEqual([]);
  });

  it('marks a sale undone, and removes nothing, when a longer file shows earlier purchases for it', async () => {
    await send(soldLots([sale()]));
    expect((await send(soldLots([earlier]))).sales).toMatchObject({ added: 0, already: 1 });
    expect(live()).toMatchObject([{ cost: 800 }]);
    expect(db.sold).toMatchObject([{ cost: 1010, undone_at: expect.any(String) }, { cost: 800, undone_at: null }]);
  });

  it.each([['the table is not there yet', 'select', 'PGRST205'], ['the save is refused', 'insert', '42501']])('saves the holdings and says the sales were not kept when %s', async (_when, step, code) => {
    db.fail = { [step]: { code } };
    expect(await send(soldLots([sale()]))).toMatchObject({ ok: true, added: 1, sales: { added: 0, already: 0, lost: ['ZZA.AX'] } });
    expect(db.holdings).toHaveLength(1);
    expect(db.sold).toEqual([]);
  });

  it('puts the old rows back when the ones to replace them do not save', async () => {
    await send(soldLots([sale()]));
    db.fail = { insert: { code: '57014' } };
    expect((await send(soldLots([earlier]))).sales.lost).toEqual(['ZZA.AX']);
    expect(live()).toMatchObject([{ cost: 1010 }]);
  });

  it('leaves out the whole name of a row the table would refuse, and keeps the others', async () => {
    const [bad] = soldLots([sale({ symbol: 'ZZB.AX' })]);
    const reply = await send([{ ...bad, quantity: -1 }, ...soldLots([sale(), sale({ symbol: 'ZZB.AX', shares: 3 })])]);
    expect(reply.sales).toMatchObject({ added: 1, lost: ['ZZB.AX'] });
    expect(db.sold.map(({ symbol }) => symbol)).toEqual(['ZZA.AX']);
  });

  it('does not keep sales read under a code the market lists as another', async () => {
    const reply = await send(soldLots([sale({ symbol: 'ZZR', currency: 'USD' })]), [{ ...lot, symbol: 'ZZR' }]);
    expect(reply).toMatchObject({ ok: true, added: 1, sales: { added: 0, lost: ['ZZR'] } });
  });

  it('says nothing of sales when none were sent', async () => {
    expect(await send(undefined)).not.toHaveProperty('sales');
  });
});
