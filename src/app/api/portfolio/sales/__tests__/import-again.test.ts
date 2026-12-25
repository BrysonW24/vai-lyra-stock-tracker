/** Removing a saved sale and then importing again, through the real import: what comes back, once each, and whose. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ sold: [] as Record<string, unknown>[], positions: [] as Record<string, unknown>[], user: 'me' }));

vi.mock('@/lib/supabase/ticker', () => ({ ensureTickerExists: async (symbol: string) => ({ ok: true, symbol }) }));
vi.mock('@/lib/supabase/server', () => {
  /** `sold_lots` with its own rules: a person reaches only their rows, and one live row for each piece of a sale. */
  const key = (row: Row) => JSON.stringify([row.user_id, row.trade_number ?? row.fingerprint, row.trade_number !== null, row.piece]);
  const sold = () => {
    const tests: ((row: Row) => boolean)[] = [(row) => row.user_id === db.user];
    const matching = () => db.sold.filter((row) => tests.every((test) => test(row)));
    const where = (test: (row: Row) => boolean) => (tests.push(test), query);
    let patch: Row = {};
    const query = {
      select: () => query,
      order: () => query,
      eq: (column: string, value: unknown) => where((row) => row[column] === value),
      is: (column: string, value: unknown) => where((row) => (row[column] ?? null) === value),
      in: (column: string, values: unknown[]) => where((row) => values.includes(row[column])),
      range: async (from: number, to: number) => ({ data: matching().slice(from, to + 1).map((row) => ({ ...row })), error: null }),
      update: (values: Row) => ((patch = values), query),
      insert: async (rows: Row[]) => {
        const live = new Set(db.sold.filter((row) => !row.undone_at).map(key));
        if (rows.some((row) => live.has(key(row)))) return { error: { code: '23505' } };
        const created_at = new Date().toISOString();
        db.sold.push(...rows.map((row, n) => ({ id: `00000000-0000-4000-8000-${String(db.sold.length + n).padStart(12, '0')}`, created_at, undone_at: null, ...row })));
        return { error: null };
      },
      then: (done: (value: unknown) => unknown) => {
        const rows = matching();
        const rest = new Set(db.sold.filter((row) => !row.undone_at && !rows.includes(row)).map(key));
        const refused = patch.undone_at === null && rows.some((row) => rest.has(key(row)));
        if (!refused) for (const row of rows) Object.assign(row, patch);
        return Promise.resolve({ data: null, error: refused ? { code: '23505' } : null }).then(done);
      },
    };
    return query;
  };
  const positions = {
    select: () => ({ eq: async () => ({ data: db.positions, error: null }) }),
    insert: (row: Row) => ({ select: () => ({ single: async () => (db.positions.push({ id: `h${db.positions.length}`, ...row }), { data: db.positions.at(-1), error: null }) }) }),
  };
  return {
    createSupabaseServerClient: async () => ({
      auth: { getUser: async () => ({ data: { user: { id: db.user } } }) },
      from: (table: string) => (table === 'sold_lots' ? sold() : positions),
    }),
  };
});

import { parseBrokerCsv } from '@/lib/portfolio-import/parse';
import { soldLots } from '@/lib/true-return/sold-lots';
import { POST as importFile } from '../../import/route';
import { DELETE, GET, POST } from '../route';

const FILE = ['ZZA.AX,2025-02-03,Buy,10,100', 'ZZA.AX,2025-03-05,Buy,20,120', 'ZZA.AX,2026-05-04,Sell,12,150', 'ZZA.AX,2026-06-01,Sell,8,160'];
/** The same trades from further back, so an earlier purchase is found for both sales. */
const LONGER = ['ZZA.AX,2023-01-10,Buy,15,80', ...FILE];

const post = (body: unknown) => new Request('http://x', { method: 'POST', body: JSON.stringify(body) }) as never;
let at = 0;
/** A minute apart, as a person's own presses would be. */
const later = () => vi.setSystemTime(Date.UTC(2026, 11, 25, 3, (at += 1)));
const save = async (rows: string[]) => {
  later();
  const read = parseBrokerCsv(['Symbol,Trade Date,Side,Quantity,Price', ...rows].join('\n'));
  if (!read.ok) throw new Error(read.error);
  return (await (await importFile(post({ holdings: [{ symbol: 'ZZA.AX', quantity: 10, averageBuyPrice: 120, brokerageFee: 0, purchaseDate: '2025-03-05' }], sales: soldLots(read.sales) }))).json()).sales;
};
const list = async () => (await (await GET()).json()).sales as { id: string; soldOn: string; shares: number }[];
const remove = async (id: string) => {
  later();
  return (await DELETE(post({ ids: [id] }))).json();
};
const putBack = async (removedAt: string) => {
  later();
  const response = await POST(post({ removedAt }));
  return { status: response.status, body: await response.json() };
};
/** What the live rows say, without the ids and times each save gives them. */
const kept = () => db.sold.filter((row) => !row.undone_at).map(({ sold_on, bought_on, quantity, cost, proceeds }) => JSON.stringify([sold_on, bought_on, quantity, cost, proceeds])).sort();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at = 0;
  Object.assign(db, { sold: [], positions: [], user: 'me' });
});

describe('a removed sale', () => {
  it('leaves the other sale and the holdings exactly as they were, and the same file brings it back exactly', async () => {
    await save(FILE);
    const before = kept();
    const holdings = JSON.stringify(db.positions);
    const [june, may] = await list();
    expect([june!.soldOn, may!.soldOn]).toEqual(['2026-06-01', '2026-05-04']);
    await remove(may!.id);
    expect(kept()).toEqual(before.filter((row) => row.includes('2026-06-01')));
    expect(JSON.stringify(db.positions)).toBe(holdings);
    expect(await save(FILE)).toMatchObject({ added: 1, already: 1, lost: [] });
    expect(kept()).toEqual(before);
  });

  it('comes back once from a longer file, which also corrects the sale that stayed', async () => {
    await save(FILE);
    const [, may] = await list();
    await remove(may!.id);
    expect(await save(LONGER)).toMatchObject({ lost: [] });
    const after = kept();
    expect((await list()).map(({ soldOn, shares }) => [soldOn, shares])).toEqual([['2026-06-01', 8], ['2026-05-04', 12]]);
    // As if nothing had ever been removed.
    db.sold = [];
    await save(LONGER);
    expect(after).toEqual(kept());
  });

  it('is put back alone, never with the rows a longer file replaced', async () => {
    await save(FILE);
    await save(LONGER);
    const before = kept();
    const replaced = db.sold.filter((row) => row.undone_at).length;
    expect(replaced).toBeGreaterThan(0);
    const [june] = await list();
    const { removedAt } = await remove(june!.id);
    expect((await putBack(removedAt)).status).toBe(200);
    expect(kept()).toEqual(before);
    expect(db.sold.filter((row) => row.undone_at)).toHaveLength(replaced);
  });

  it('cannot be put back over the same file imported since', async () => {
    await save(FILE);
    const { removedAt } = await remove((await list())[0]!.id);
    await save(FILE);
    const before = kept();
    expect(await putBack(removedAt)).toEqual({ status: 409, body: { ok: false, why: 'newer' } });
    expect(kept()).toEqual(before);
  });
});

it('one person cannot see, remove or put back another\'s, even with their ids and the time of their removal', async () => {
  await save(FILE);
  const [june, may] = await list();
  const { removedAt } = await remove(june!.id);
  const before = JSON.stringify(db.sold);
  db.user = 'someone';
  expect(await list()).toEqual([]);
  expect(await remove(may!.id)).toEqual({ ok: false, why: 'gone' });
  expect((await putBack(removedAt)).status).toBe(500);
  expect(JSON.stringify(db.sold)).toBe(before);
});
