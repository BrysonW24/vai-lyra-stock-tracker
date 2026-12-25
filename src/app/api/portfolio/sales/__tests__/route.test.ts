/** Listing, removing and putting back saved sales: a person's own only, whole sales only, all of them or none. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  user: { id: 'me' } as { id: string } | null,
  configured: true,
  readFails: false,
  /** Which updates fail, counted from 1. */
  failUpdates: [] as number[],
  updates: 0,
  /** Every filter sent, which travels in the address of the database's own request. */
  filters: [] as [string, unknown][],
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => (db.configured ? {
    auth: { getUser: async () => ({ data: { user: db.user } }) },
    from: () => {
      // As the table's own policy does it: another person's rows are not there.
      const tests: ((row: Row) => boolean)[] = [(row) => row.user_id === db.user?.id];
      let patch: Row | null = null;
      const add = (column: string, value: unknown, test: (row: Row) => boolean) => {
        db.filters.push([column, value]);
        tests.push(test);
        return query;
      };
      const matching = () => db.rows.filter((row) => tests.every((test) => test(row)));
      const query = {
        select: () => query,
        update: (values: Row) => ((patch = values), query),
        eq: (column: string, value: unknown) => add(column, value, (row) => row[column] === value),
        is: (column: string, value: unknown) => add(column, value, (row) => (row[column] ?? null) === value),
        in: (column: string, values: unknown[]) => add(column, values, (row) => values.includes(row[column])),
        order: () => query,
        range: async (from: number, to: number) => (db.readFails ? { data: null, error: { message: 'down' } } : { data: matching().slice(from, to + 1), error: null }),
        then: (done: (value: unknown) => unknown) => {
          db.updates += 1;
          const error = db.failUpdates.includes(db.updates) ? { message: 'Key (fingerprint)=(2026-05-04|ZZB.AX|sell|10|250|1) already exists.' } : null;
          if (!error) for (const row of matching()) Object.assign(row, patch);
          return Promise.resolve({ data: null, error }).then(done);
        },
      };
      return query;
    },
  } : null),
}));

import { DELETE, GET, POST } from '../route';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const FIRST = '2026-12-19T22:05:00.123456+00:00';
const SECOND = '2026-12-25T03:14:00.654321+00:00';
const row = (n: number, over: Row = {}): Row => ({
  id: id(n), user_id: 'me', symbol: 'ZZA.AX', currency: 'AUD', quantity: '4', bought_on: '2025-02-03', cost: '560', sold_on: '2026-05-04', proceeds: '610',
  source: 'import', trade_number: null, fingerprint: '2026-05-04|ZZA.AX|sell|4|155|1', piece: 1, created_at: SECOND, undone_at: null, ...over,
});
const send = (method: string, body: unknown) => new Request('http://x/api/portfolio/sales', { method, body: JSON.stringify(body) }) as never;
const list = async () => (await (await GET()).json()).sales as { id: string; symbol: string }[];
const remove = async (...ids: string[]) => {
  const response = await DELETE(send('DELETE', { ids }));
  return { status: response.status, body: await response.json() };
};
const putBack = async (removedAt: unknown) => {
  const response = await POST(send('POST', { removedAt }));
  return { status: response.status, body: await response.json() };
};
const live = () => db.rows.filter((one) => one.undone_at === null).map((one) => one.id);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-25T04:00:00Z'));
  Object.assign(db, { user: { id: 'me' }, configured: true, readFails: false, failUpdates: [], updates: 0, filters: [] });
  db.rows = [
    row(1),
    // One sale that used two purchases.
    row(2, { symbol: 'ZZB.AX', quantity: '6', proceeds: '1494', trade_number: 'commsec:77', fingerprint: '2026-05-04|ZZB.AX|sell|10|250|1' }),
    row(3, { symbol: 'ZZB.AX', quantity: '4', proceeds: '996', trade_number: 'commsec:77', fingerprint: '2026-05-04|ZZB.AX|sell|10|250|1', piece: 2, bought_on: '2025-06-03' }),
    row(4, { symbol: 'ZZC', currency: 'USD', sold_on: '2026-03-18', fingerprint: '2026-03-18|ZZC|sell|4|155|1', created_at: FIRST }),
    row(5, { user_id: 'someone', symbol: 'ZZD' }),
  ];
});

describe('the list', () => {
  it('has each of the person\'s own sales once, newest first', async () => {
    expect(await list()).toEqual([
      { id: id(1), symbol: 'ZZA.AX', currency: 'AUD', shares: 4, price: 155, brokerage: 10, soldOn: '2026-05-04', savedAt: SECOND, broker: null },
      { id: id(2), symbol: 'ZZB.AX', currency: 'AUD', shares: 10, price: 250, brokerage: 10, soldOn: '2026-05-04', savedAt: SECOND, broker: 'CommSec' },
      { id: id(4), symbol: 'ZZC', currency: 'USD', shares: 4, price: 155, brokerage: 10, soldOn: '2026-03-18', savedAt: FIRST, broker: null },
    ]);
  });

  it('says it failed when it could not be read, and never that there are none', async () => {
    db.readFails = true;
    const response = await GET();
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ ok: false, why: 'failed' });
    db.readFails = false;
    db.rows = [];
    expect(await list()).toEqual([]);
  });

  it('answers nobody who is not signed in, and says when there is no account to read', async () => {
    db.user = null;
    expect((await GET()).status).toBe(401);
    expect((await remove(id(1))).status).toBe(401);
    expect((await putBack('2026-12-25T04:00:00.000Z')).status).toBe(401);
    db.configured = false;
    expect(await (await GET()).json()).toEqual({ ok: false, demo: true });
  });
});

describe('removing', () => {
  it('marks every row of the sale, whichever of them it was asked by, and deletes nothing', async () => {
    expect((await remove(id(3))).body).toEqual({ ok: true, removedAt: '2026-12-25T04:00:00.000Z' });
    expect(live()).toEqual([id(1), id(4), id(5)]);
    expect(db.rows).toHaveLength(5);
    expect((await list()).map(({ symbol }) => symbol)).toEqual(['ZZA.AX', 'ZZC']);
  });

  it('removes nothing when one of them is somebody else\'s or already gone', async () => {
    expect(await remove(id(1), id(5))).toEqual({ status: 409, body: { ok: false, why: 'gone' } });
    expect(live()).toHaveLength(5);
    await remove(id(1));
    expect((await remove(id(1), id(4))).status).toBe(409);
    expect(live()).toContain(id(4));
  });

  it('puts the first part back when a later part fails, and says so when it cannot', async () => {
    // 150 purchases behind one sale take two requests.
    db.rows = Array.from({ length: 150 }, (_, n) => row(n + 1, { piece: n + 1, quantity: '1' }));
    db.failUpdates = [2];
    expect((await remove(id(1))).body).toEqual({ ok: false, why: 'failed' });
    expect(live()).toHaveLength(150);
    Object.assign(db, { updates: 0, failUpdates: [2, 3] });
    expect((await remove(id(1))).body).toEqual({ ok: false, why: 'partly' });
  });

  it('refuses a list it cannot read', async () => {
    for (const ids of [undefined, [], 'all', ['1 or true'], [id(1), 7]]) {
      expect((await DELETE(send('DELETE', { ids }))).status).toBe(400);
    }
    expect(live()).toHaveLength(5);
  });
});

describe('putting back', () => {
  it('brings back that removal and no other', async () => {
    const first = (await remove(id(1))).body.removedAt;
    vi.setSystemTime(new Date('2026-12-25T04:01:00Z'));
    await remove(id(4));
    expect(await putBack(first)).toEqual({ status: 200, body: { ok: true } });
    expect(live()).toEqual([id(1), id(2), id(3), id(5)]);
  });

  it('refuses once a later import has saved the same share again', async () => {
    const { removedAt } = (await remove(id(1))).body;
    db.rows.push(row(9, { created_at: '2026-12-25T04:00:30.5+00:00' }));
    expect(await putBack(removedAt)).toEqual({ status: 409, body: { ok: false, why: 'newer' } });
    expect(live()).not.toContain(id(1));
  });

  it('is not said to have worked when there is nothing to put back, or the database refuses', async () => {
    expect((await putBack('2026-12-25T01:00:00.000Z')).status).toBe(500);
    expect((await putBack('yesterday')).status).toBe(400);
    const { removedAt } = (await remove(id(1))).body;
    db.failUpdates = [db.updates + 1];
    const refused = await putBack(removedAt);
    // The database's own message quotes the row, so none of it is passed on.
    expect(refused).toEqual({ status: 500, body: { ok: false, why: 'failed' } });
  });
});

it('sends the database no share, price or day in the address of a request', async () => {
  const { removedAt } = (await remove(id(2), id(4))).body;
  await putBack(removedAt);
  expect([...new Set(db.filters.map(([column]) => column))].sort()).toEqual(['id', 'source', 'undone_at', 'user_id']);
});
