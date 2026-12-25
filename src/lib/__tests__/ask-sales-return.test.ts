// @vitest-environment node
/**
 * Portfolio's one return with sales recorded in Ask to an account. Each row is as log_sell_trade (migration 149) saves
 * it, numbers as text the way the database hands them over. Every share and figure is made up, and every sum is worked
 * by hand beside it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parcelsOf, trueReturnIn } from '@/lib/true-return/true-return';
import type { SoldShares } from '@/lib/true-return/sold-shares';
import type { PortfolioHolding } from '@/types/scanner';

vi.mock('server-only', () => ({}));
type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, columns: {} as Record<string, string> }));
function table(name: string) {
  const query = {
    select: (columns: string) => ((db.columns[name] = columns), query),
    eq: () => query, is: () => query, gt: () => query, gte: () => query, order: () => query,
    range: async (from: number) => ({ data: from === 0 ? (db.tables[name] ?? []) : [], error: null }),
  };
  return query;
}
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'owner' } } }) }, from: table }) }));
vi.mock('@/lib/market/corporate-actions', () => ({ readHoldingActions: async () => ({}) }));
vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));
vi.mock('@/lib/market/daily-closes', () => ({ readDailyCloses: async () => null }));

const { readGoalSales } = await import('@/lib/goal-colour-read');

const TODAY = '2026-12-24';
const readers = {
  splits: async (symbols: string[]) => Object.fromEntries(symbols.map((symbol) => [symbol, { currency: null, dividends: [], splits: [], readAt: `${TODAY}T00:00:00Z`, closes: {} }])),
  retired: async () => false,
};
const read = (atAverage = true) => readGoalSales(TODAY, readers, '1900-01-01', { atAverage }) as Promise<SoldShares>;

/** A sale of TST1: how many, at what price, what was held just before it, and its own fee. */
const sale = (id: string, day: string, shares: number, price: number, before: { held: number; average: number | null; fees?: number | null; bought?: string | null }, over: Row = {}): Row => ({
  id, symbol: 'TST1', side: 'sell', notional_value: String(shares * price), quantity_delta: String(-shares), fill_price: String(price), cash_delta: String(shares * price),
  status: 'applied', source: 'chat', created_at: `${day}T03:00:00Z`, undone_at: null, currency: 'USD', traded_on: day, fee: '0',
  previous_quantity: String(before.held), previous_average_buy_price: before.average === null ? null : String(before.average),
  previous_brokerage_fee: before.fees === undefined || before.fees === null ? null : String(before.fees),
  previous_purchase_date: before.bought === undefined ? '2026-02-02' : before.bought, ...over,
});
const holding = (quantity: number, averagePrice: number, brokerageFee: number, price: number) =>
  ({ symbol: 'TST1', currency: 'USD', quantity, averagePrice, brokerageFee, marketValue: quantity * price, purchaseDate: '2026-02-02' }) as PortfolioHolding;
/** The index: 100 when the shares were bought, 110 from 1 June on. */
const index = { dates: ['2026-02-02', '2026-06-01', '2026-12-23'], closes: [100, 110, 110] };
const returnOf = (sold: SoldShares, holdings: PortfolioHolding[]) => trueReturnIn(parcelsOf(holdings, sold), 'USD', { indices: { USD: index } }, null, null)!;

beforeEach(() => {
  db.tables = {};
  db.columns = {};
});

describe('a part sale', () => {
  it('and the shares kept add up to what was paid, the buying fee counted once', async () => {
    // Bought 10 at 100 with a fee of 10, so 1,010 paid. Sold 4 at 150. The other 6 are at 126.
    db.tables.user_trade_logs = [sale('a', '2026-06-01', 4, 150, { held: 10, average: 100, fees: 10 })];
    const sold = await read();
    expect(sold.parcels).toMatchObject([{ symbol: 'TST1', shares: 4, cost: 400, worth: 600, boughtOn: '2026-02-02', soldOn: '2026-06-01', atAverage: true }]);
    expect(sold.leftOut).toEqual([]);
    const row = returnOf(sold, [holding(6, 100, 10, 126)]);
    expect([row.sold.cost, row.held.cost, row.total.cost]).toEqual([400, 610, 1010]);
    // 600 - 400 = 200 on what was sold; 756 - 610 = 146 on what is held.
    expect(row.sold.gain).toBeCloseTo(200, 6);
    expect(row.held.gain).toBeCloseTo(146, 6);
    expect(row.yoursPct).toBeCloseTo((346 / 1010) * 100, 6);
    // The same 1,010 in the index made a tenth on both halves.
    expect(row.indexPct).toBeCloseTo(10, 6);
  });
});

describe('everything sold', () => {
  it('in one sale has the whole buying fee and the sale’s own', async () => {
    // Paid 10 x 100 + 10 = 1,010. Brought in 10 x 120 - 15 = 1,185. Made 175.
    db.tables.user_trade_logs = [sale('a', '2026-06-01', 10, 120, { held: 10, average: 100, fees: 10 }, { fee: '15' })];
    const row = returnOf(await read(), []);
    expect(row.held.cost).toBe(0);
    expect(row.total.cost).toBeCloseTo(1010, 6);
    expect(row.total.gain).toBeCloseTo(175, 6);
  });

  it('in two sales counts every share and the buying fee once', async () => {
    // Paid 1,010. 4 at 150 is 600, then 6 at 90 is 540. Made 130.
    db.tables.user_trade_logs = [
      sale('a', '2026-06-01', 4, 150, { held: 10, average: 100, fees: 10 }),
      sale('b', '2026-07-01', 6, 90, { held: 6, average: 100, fees: 10 }),
    ];
    const sold = await read();
    expect(sold.parcels.map(({ cost }) => cost)).toEqual([400, 610]);
    expect(returnOf(sold, []).total.gain).toBeCloseTo(130, 6);
  });

  it('with a purchase between the sales costs each sale at the average of its own day', async () => {
    // 10 at 100. Sold 4 at 150. Bought 4 at 150, so 10 at an average of 120. Sold those 10 at 130.
    // Paid 1,000 + 600 = 1,600. Brought in 600 + 1,300 = 1,900. Made 300.
    db.tables.user_trade_logs = [
      sale('a', '2026-06-01', 4, 150, { held: 10, average: 100 }),
      sale('b', '2026-08-03', 10, 130, { held: 10, average: 120 }),
    ];
    const sold = await read();
    expect(sold.parcels.map(({ cost }) => cost)).toEqual([400, 1200]);
    const row = returnOf(sold, []);
    expect([row.total.cost, row.total.gain]).toEqual([1600, 300]);
  });

  it('and bought again later is a holding of its own', async () => {
    db.tables.user_trade_logs = [
      sale('a', '2026-06-01', 10, 120, { held: 10, average: 100, fees: 10 }),
      sale('b', '2026-09-01', 5, 210, { held: 5, average: 200, bought: '2026-08-03' }),
    ];
    const sold = await read();
    expect(sold.parcels.map(({ boughtOn, cost }) => [boughtOn, cost])).toEqual([['2026-02-02', 1010], ['2026-08-03', 1000]]);
    expect(sold.leftOut).toEqual([]);
  });
});

describe('what the row does not say is never guessed', () => {
  it.each([
    ['date', { held: 10, average: 100, bought: null }],
    ['cost', { held: 10, average: null }],
  ] as const)('a sale with no %s is left out by name', async (reason, before) => {
    db.tables.user_trade_logs = [sale('a', '2026-06-01', 10, 120, before)];
    const sold = await read();
    expect(sold.parcels).toEqual([]);
    expect(sold.leftOut).toMatchObject([{ symbol: 'TST1', soldOn: '2026-06-01', shares: 10, reason }]);
  });

  it('nor is a sale with no holding beside it', async () => {
    db.tables.user_trade_logs = [sale('a', '2026-06-01', 10, 120, { held: 10, average: 100 }, { previous_quantity: null })];
    expect((await read()).leftOut).toMatchObject([{ symbol: 'TST1', reason: 'record' }]);
  });
});

it('counts a sale recorded in Ask and listed in a broker’s file once, from the file', async () => {
  db.tables.user_trade_logs = [sale('a', '2026-06-01', 10, 120, { held: 10, average: 100 })];
  db.tables.sold_lots = [{ id: 'lot-1', symbol: 'TST1', currency: 'USD', quantity: 10, bought_on: '2026-02-02', cost: 1005, sold_on: '2026-06-01', proceeds: 1195, trade_number: null, fingerprint: '2026-06-01|TST1|sell|10|120|1', piece: 1, created_at: '2026-06-02T01:00:00Z' }];
  const sold = await read();
  expect(sold.parcels).toHaveLength(1);
  expect(sold.parcels[0]).toMatchObject({ cost: 1005, worth: 1195 });
  expect(sold.parcels[0]!.atAverage).toBeUndefined();
});

it('is asked for by Portfolio alone: the goal’s read still leaves the sale out, and asks for no more than before', async () => {
  db.tables.user_trade_logs = [sale('a', '2026-06-01', 4, 150, { held: 10, average: 100, fees: 10 })];
  const goal = await readGoalSales(TODAY, readers, '1900-01-01');
  expect(goal?.parcels).toEqual([]);
  expect(goal?.leftOut).toMatchObject([{ symbol: 'TST1', reason: 'record' }]);
  expect(db.columns.user_trade_logs).not.toContain('previous_');
});
