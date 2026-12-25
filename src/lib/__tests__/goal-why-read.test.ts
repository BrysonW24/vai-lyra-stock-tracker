// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import type { SavedGoal } from '@/lib/goal-input';
import type { SoldShares } from '@/lib/true-return/sold-shares';

vi.mock('server-only', () => ({}));

/** What the reader's trade log answers, whether it fails, and every filter asked of it. */
const db = vi.hoisted(() => ({ user: 'owner' as string | null, rows: [] as object[], fails: false, filters: [] as string[] }));
function table(name: string) {
  const note = (words: string) => (db.filters.push(words), query);
  const query = {
    select: () => query,
    eq: (column: string, value: unknown) => note(`${name}.${column}=${String(value)}`),
    gte: (column: string, value: unknown) => note(`${name}.${column}>=${String(value)}`),
    order: () => query,
    range: async (from: number) => (db.fails ? { data: null, error: { code: '57014' } } : { data: from === 0 ? db.rows : [], error: null }),
  };
  return query;
}
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null } }) }, from: table }),
}));
vi.mock('@/lib/market/corporate-actions', () => ({ readHoldingActions: async () => ({}) }));
vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));

const { pathNow } = await import('@/lib/goal-why');
const { readBuysSince, readGoalWhy } = await import('@/lib/goal-why-read');

const TODAY = '2026-12-25';
const goal: SavedGoal = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-24', monthlyAddition: 500, additionDay: 24, currency: 'AUD' };
const holding = { ...demoDashboardData.portfolio[0]!, symbol: 'BHP.AX', currency: 'AUD', quantity: 100, averagePrice: 10, currentPrice: 45, purchaseDate: '2026-01-05', splitNote: undefined };
const series = (from: number, to: number) => ({ dates: ['2026-06-24', '2026-12-24'], closes: [from, to] });
const CLOSES: Record<string, ReturnType<typeof series> | null> = {};
const asked: string[][] = [];
const none = { parcels: [], leftOut: [], kept: {} } as unknown as SoldShares;
const readers = (over: object = {}) => ({
  read: (async (symbol: string, range: string) => {
    asked.push([symbol, range]);
    return CLOSES[symbol] ?? null;
  }) as never,
  readSales: async () => none,
  readBuys: async () => [],
  ...over,
});
const why = (over: object = {}, plan = goal) => readGoalWhy({ goal: plan, path: pathNow(plan, TODAY, 87_100)!, months: [], holdings: [holding], fx: null, today: TODAY }, readers(over));

beforeEach(() => {
  Object.assign(db, { user: 'owner', rows: [], fails: false, filters: [] });
  Object.assign(CLOSES, { 'BHP.AX': series(40, 44), '^AXJO': series(8_000, 8_400), '^GSPC': series(6_000, 6_600) });
  asked.length = 0;
});

describe('everything the page of why reads', () => {
  it('reads each share and the two indexes by name alone, over the days since the path started', async () => {
    const said = await why();
    expect(said.shares).toMatchObject({ moved: 500, shares: [{ symbol: 'BHP.AX', change: 500 }] });
    expect(said.indexes.map(({ name, pct }) => [name, Math.round(pct!)])).toEqual([['ASX 200', 5], ['S&P 500', 10]]);
    expect(asked.sort()).toEqual([['BHP.AX', '1y'], ['^AXJO', '1y'], ['^GSPC', '1y']]);
  });

  it('reads five years for a path that started more than a year ago', async () => {
    await why({}, { ...goal, startDate: '2024-06-24' });
    expect(new Set(asked.map(([, range]) => range))).toEqual(new Set(['5y']));
  });

  it('names the share whose closes did not load, and still hands back the rest', async () => {
    CLOSES['BHP.AX'] = null;
    const said = await why();
    expect(said.shares).toEqual({ unread: { symbol: 'BHP.AX', missing: 'closes' } });
    expect(said.added?.assumed).toBe(3_000);
    expect(said.indexes[0]?.pct).toBeCloseTo(5);
  });

  it('leaves out an index that did not load, and keeps the reason', async () => {
    CLOSES['^GSPC'] = null;
    const said = await why();
    expect(said.shares).toMatchObject({ moved: 500 });
    expect(said.indexes[1]).toEqual({ name: 'S&P 500', pct: null });
  });

  it.each([['the sales', { readSales: async () => null }], ['the purchases', { readBuys: async () => null }], ['the read itself', { readSales: async () => { throw new Error('down'); } }]])('gives no reason when %s could not be read', async (_what, over) => {
    expect((await why(over)).shares).toEqual({ unread: { symbol: null, missing: 'shares' } });
  });

  it('names a share whose sale cannot be counted', async () => {
    const sold = { ...none, leftOut: [{ symbol: 'CBA.AX', soldOn: '2026-10-01' }] } as unknown as SoldShares;
    expect((await why({ readSales: async () => sold })).shares).toEqual({ unread: { symbol: 'CBA.AX', missing: 'sale' } });
  });
});

describe('the purchases logged since', () => {
  const row = { id: '1', symbol: 'BHP.AX', currency: 'AUD', quantity_delta: '40', fill_price: '42', traded_on: '2026-08-01', created_at: '2026-08-02T00:00:00Z' };
  it('are the reader’s own applied ones, and one with no day or currency is left with its holding', async () => {
    db.rows = [row, { ...row, id: '2', traded_on: null }, { ...row, id: '3', currency: null }];
    expect(await readBuysSince('2026-06-24')).toEqual([{ symbol: 'BHP.AX', currency: 'AUD', day: '2026-08-01', shares: 40, price: 42 }]);
    expect(db.filters).toEqual(expect.arrayContaining(['user_trade_logs.user_id=owner', 'user_trade_logs.status=applied', 'user_trade_logs.side=buy']));
  });
  it('are not "none" when they could not be read, or nobody is signed in', async () => {
    db.fails = true;
    expect(await readBuysSince('2026-06-24')).toBeNull();
    Object.assign(db, { fails: false, user: null });
    expect(await readBuysSince('2026-06-24')).toBeNull();
  });
});
