// @vitest-environment node
/**
 * Sales recorded in Ask to an account, in Portfolio's one return, the goal card's colour and the goal page's reason. Each
 * row is as log_sell_trade (migration 149) saves it, numbers as text the way the database hands them over. Every share
 * and figure is made up, and every sum is worked by hand beside it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { colourSales } from '@/lib/goal-colour';
import type { SavedGoal } from '@/lib/goal-input';
import { pathNow, sharesSince } from '@/lib/goal-why';
import type { SalesReaders } from '@/lib/goal-colour-read';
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
const { readGoalWhy } = await import('@/lib/goal-why-read');

const TODAY = '2026-12-24';
const readers = {
  splits: async (symbols: string[]) => Object.fromEntries(symbols.map((symbol) => [symbol, { currency: null, dividends: [], splits: [], readAt: `${TODAY}T00:00:00Z`, closes: {} }])),
  retired: async () => false,
};
const read = (from = '1900-01-01', given: SalesReaders = readers) => readGoalSales(TODAY, given, from) as Promise<SoldShares>;

/** A sale of TST1: how many, at what price, and what was held just before it. The app saves a fee of 0 when none is typed. */
const sale = (id: string, day: string, shares: number, price: number, before: { held: number; average: number | null; fees?: number | null; bought?: string | null }, over: Row = {}): Row => ({
  id, symbol: 'TST1', side: 'sell', notional_value: String(shares * price), quantity_delta: String(-shares), fill_price: String(price), cash_delta: String(shares * price),
  status: 'applied', source: 'chat', created_at: `${day}T03:00:00Z`, undone_at: null, currency: 'USD', traded_on: day, fee: '0', portfolio_position_id: 'row-1',
  previous_quantity: String(before.held), previous_average_buy_price: before.average === null ? null : String(before.average),
  previous_brokerage_fee: before.fees === null ? null : String(before.fees ?? 0),
  previous_purchase_date: before.bought === undefined ? '2026-02-02' : before.bought, ...over,
});
const holding = (quantity: number, averagePrice: number, brokerageFee: number, price: number) =>
  ({ id: 'row-1', symbol: 'TST1', currency: 'USD', quantity, averagePrice, currentPrice: price, brokerageFee, marketValue: quantity * price, purchaseDate: '2026-02-02' }) as PortfolioHolding;
/** The index: 100 when the shares were bought, 110 from 1 June on. */
const index = { dates: ['2026-02-02', '2026-06-01', '2026-12-23'], closes: [100, 110, 110] };
const returnOf = (sold: SoldShares, holdings: PortfolioHolding[]) => trueReturnIn(parcelsOf(holdings, sold), 'USD', { indices: { USD: index } }, null, null)!;

beforeEach(() => {
  db.tables = {};
  db.columns = {};
});

describe('a part sale', () => {
  it('and the shares kept add up to what was paid, the buying fee counted once', async () => {
    // Bought 10 at 100 with a fee of 10, so 1,010 paid. Sold 4 at 150, with 4 of the fee. The other 6 are at 126, with 6 of it.
    // The account still has the whole 10 on those 6.
    db.tables.user_trade_logs = [sale('a', '2026-06-01', 4, 150, { held: 10, average: 100, fees: 10 })];
    const sold = await read();
    expect(sold.parcels).toMatchObject([{ symbol: 'TST1', shares: 4, cost: 404, worth: 600, boughtOn: '2026-02-02', soldOn: '2026-06-01', atAverage: true }]);
    expect(sold.leftOut).toEqual([]);
    const row = returnOf(sold, [holding(6, 100, 10, 126)]);
    expect([row.sold.cost, row.held.cost, row.total.cost]).toEqual([404, 606, 1010]);
    // 600 - 404 = 196 on what was sold; 756 - 606 = 150 on what is held.
    expect(row.sold.gain).toBeCloseTo(196, 6);
    expect(row.held.gain).toBeCloseTo(150, 6);
    expect(row.yoursPct).toBeCloseTo((346 / 1010) * 100, 6);
    // The same 1,010 in the index made a tenth on both halves.
    expect(row.indexPct).toBeCloseTo(10, 6);
  });

  it('after another takes its part of the fee that is left, not of the whole', async () => {
    // 4 of 10 take 4 of the fee. 3 of the 6 left take half of the other 6. 3 are held with the last 3.
    db.tables.user_trade_logs = [
      sale('b', '2026-07-01', 3, 150, { held: 6, average: 100, fees: 10 }),
      sale('a', '2026-06-01', 4, 150, { held: 10, average: 100, fees: 10 }),
    ];
    const sold = await read();
    expect(sold.parcels.map(({ cost }) => cost)).toEqual([404, 303]);
    const row = returnOf(sold, [holding(3, 100, 10, 126)]);
    expect([row.held.cost, row.total.cost]).toEqual([303, 1010]);
    // The goal's months hold only the second one. The first took its part all the same.
    expect((await read('2026-06-15')).parcels.map(({ cost }) => cost)).toEqual([303]);
  });

  it('with more bought after it leaves the new fee on the shares held', async () => {
    // 4 of the first fee went with the sale. 4 more at 150 with a fee of 5: 15 is saved, 11 of it still belongs to the 10 held.
    db.tables.user_trade_logs = [sale('a', '2026-06-01', 4, 150, { held: 10, average: 100, fees: 10 })];
    const row = returnOf(await read(), [holding(10, 120, 15, 126)]);
    // Paid 1,000 + 10 + 600 + 5 = 1,615.
    expect([row.sold.cost, row.held.cost, row.total.cost]).toEqual([404, 1211, 1615]);
  });

  it('takes nothing off a smaller fee typed since, which is for the shares then held', async () => {
    db.tables.user_trade_logs = [sale('a', '2026-06-01', 4, 150, { held: 10, average: 100, fees: 10 })];
    const row = returnOf(await read(), [holding(6, 100, 6, 126)]);
    expect([row.sold.cost, row.held.cost, row.total.cost]).toEqual([404, 606, 1010]);
  });

  it('takes nothing off another row of the same share', async () => {
    db.tables.user_trade_logs = [sale('a', '2026-06-01', 4, 150, { held: 10, average: 100, fees: 10 })];
    const row = returnOf(await read(), [holding(6, 100, 10, 126), { ...holding(2, 110, 10, 126), id: 'row-2' }]);
    // 600 + 6, and 220 + 10.
    expect(row.held.cost).toBe(836);
  });
});

describe('a share split', () => {
  /** 10 for 1 on 2 March, or 4 for 1 on 3 August. Closes are in today's shares, as the source gives them. */
  const split = (date: string, factor: number, close: number) => ({ ...readers, splits: async () => ({ TST1: { currency: null, dividends: [], splits: [{ date, factor, label: `${factor}-for-1` }], readAt: `${TODAY}T00:00:00Z`, closes: { '2026-02-02': close } } }) });

  it('between the purchase and the sale is counted when the holding was in the new shares', async () => {
    // 10 at 100 became 100 at 10. Sold 40 at 15 with 4 of the 10 fee: 404 paid, 600 back.
    db.tables.user_trade_logs = [sale('a', '2026-06-01', 40, 15, { held: 100, average: 10, fees: 10 })];
    const sold = await read(undefined, split('2026-03-02', 10, 10));
    expect(sold.parcels).toMatchObject([{ shares: 40, sharesToday: 40, cost: 404, worth: 600 }]);
  });

  it('between them leaves the sale out when the holding was still in the old shares, as the count taken off it was wrong', async () => {
    db.tables.user_trade_logs = [sale('a', '2026-06-01', 4, 15, { held: 10, average: 100, fees: 10 })];
    const sold = await read(undefined, split('2026-03-02', 10, 10));
    expect(sold.parcels).toEqual([]);
    expect(sold.leftOut).toMatchObject([{ symbol: 'TST1', shares: 4, reason: 'split' }]);
  });

  it('after the sale changes the count and no money', async () => {
    db.tables.user_trade_logs = [sale('a', '2026-06-01', 4, 150, { held: 10, average: 100, fees: 10 })];
    const sold = await read(undefined, split('2026-08-03', 4, 25));
    expect(sold.parcels).toMatchObject([{ shares: 4, sharesToday: 16, cost: 404, worth: 600 }]);
  });

  /** 10 at 100 on 5 January, a goal set on 1 February, 10 more at 140 on 2 March, then all sold. In today's shares: 10, 10 and 14. */
  const goal: SavedGoal = { kind: 'amount', targetValue: 100_000, targetDate: '2034-06-30', startAmount: 10_000, startDate: '2026-02-01', monthlyAddition: 0, additionDay: 1, currency: 'USD' };
  const bought = { symbol: 'TST1', currency: 'USD', day: '2026-03-02', shares: 10, price: 140 };
  const reasonFor = async (splitOn: string, { firstClose = 10, buyClose = 14, buys = [bought], holdings = [] as PortfolioHolding[] } = {}) => {
    const record = { currency: null, dividends: [], splits: [{ date: splitOn, factor: 10, label: '10-for-1' }], readAt: `${TODAY}T00:00:00Z`, closes: { '2026-01-05': 10, '2026-03-02': buyClose } };
    const { shares } = await readGoalWhy({ goal, path: pathNow(goal, TODAY, 12_000)!, months: [], holdings, fx: null, today: TODAY }, {
      read: (async () => ({ dates: ['2026-01-30', '2026-12-23'], closes: [firstClose, 15] })) as never,
      readSales: (today, since) => readGoalSales(today, { ...readers, splits: async () => ({ TST1: record }) }, since),
      readBuys: async () => buys,
    });
    return shares;
  };

  it('after the purchases never turns a gain into a loss: each is counted in today’s shares', async () => {
    // Split in June and the holding changed to 200 at 12, all sold at 15 in September.
    db.tables.user_trade_logs = [sale('a', '2026-09-01', 200, 15, { held: 200, average: 12, bought: '2026-01-05' })];
    // 100 x (15 - 10) and 100 x (15 - 14).
    expect(await reasonFor('2026-06-02')).toMatchObject({ moved: 600, shares: [{ symbol: 'TST1', change: 600, soldOn: '2026-09-01' }] });
  });

  it('after the sale reads the same', async () => {
    // The same 20 sold at 150 in June, in the old shares, and split in August.
    db.tables.user_trade_logs = [sale('a', '2026-06-01', 20, 150, { held: 20, average: 120, bought: '2026-01-05' })];
    expect(await reasonFor('2026-08-03')).toMatchObject({ moved: 600, shares: [{ symbol: 'TST1', change: 600, soldOn: '2026-06-01' }] });
  });

  it('then bought again after it is all sold still reads the old purchases in today’s shares', async () => {
    // 10 at 100, then 4 at 100, split in June and the holding changed to 140 at 10, all sold at 15. The goal's first day closed at 11.
    db.tables.user_trade_logs = [sale('a', '2026-09-01', 140, 15, { held: 140, average: 10, bought: '2026-01-05' })];
    const day = { firstClose: 11, buyClose: 10, buys: [{ ...bought, shares: 4, price: 100 }] };
    // 100 x (15 - 11) and 40 x (15 - 10).
    expect(await reasonFor('2026-06-02', day)).toMatchObject({ moved: 600 });
    // 10 bought again at 14 in October, now at 16: 20 more. Bought after the split, so nothing is said of one beside it.
    const again = { ...holding(10, 14, 0, 16), id: 'row-2', purchaseDate: '2026-10-01' };
    expect(await reasonFor('2026-06-02', { ...day, buys: [...day.buys, { ...bought, day: '2026-10-01', shares: 10, price: 14 }], holdings: [again] })).toMatchObject({ moved: 620, shares: [{ symbol: 'TST1', change: 620, soldOn: null }] });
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
    expect(sold.parcels.map(({ cost }) => cost)).toEqual([404, 606]);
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
    ['cost', { held: 10, average: 100, fees: null }],
  ] as const)('a sale missing its %s is left out by name: %j', async (reason, before) => {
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

describe('the goal and Portfolio', () => {
  it('count the same sale at the same cost, whichever asks', async () => {
    db.tables.user_trade_logs = [sale('a', '2026-06-01', 4, 150, { held: 10, average: 100, fees: 10 })];
    const portfolio = await read();
    const colour = (await readGoalSales(TODAY, readers))!;
    const goalSince = await read('2026-03-02');
    expect(portfolio.parcels).toHaveLength(1);
    expect(colour.parcels).toEqual(portfolio.parcels);
    expect(goalSince.parcels).toEqual(portfolio.parcels);
    // 404 for 4 is 101 each, and 600 is 150 each.
    expect(colourSales(colour, TODAY)).toEqual({ lots: [{ symbol: 'TST1', currency: 'USD', quantity: 4, boughtPrice: 101, boughtOn: '2026-02-02', soldOn: '2026-06-01', soldPrice: 150, atAverage: true }] });
  });

  it('gives the goal page its reason, where it named the share as one it could not count', async () => {
    db.tables.user_trade_logs = [sale('a', '2026-06-01', 4, 150, { held: 10, average: 100, fees: 10 })];
    const sales = colourSales(await read('2026-03-02'), TODAY, '2026-03-02');
    if ('unread' in sales) throw new Error(sales.unread);
    const since = sharesSince({ holdings: [holding(6, 100, 10, 126)], sold: sales.lots, buys: [], closes: { TST1: { dates: ['2026-03-02'], closes: [110] } }, rate: () => 1, startDate: '2026-03-02' });
    // From 110 on the first day: 4 x (150 - 110) sold and 6 x (126 - 110) held.
    expect(since).toMatchObject({ moved: 256, shares: [{ symbol: 'TST1', change: 256, soldOn: null }] });
  });

  it('do not name a sale from before the time asked for', async () => {
    db.tables.user_trade_logs = [sale('a', '2026-06-01', 4, 150, { held: 10, average: null })];
    expect((await read('2026-06-01')).leftOut).toEqual([]);
    expect((await read('2026-05-31')).leftOut).toHaveLength(1);
  });
});
