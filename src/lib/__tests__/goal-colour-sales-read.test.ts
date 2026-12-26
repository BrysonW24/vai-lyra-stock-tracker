// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { salesSince } from '@/lib/goal-colour';
import type { LocalTradeLog } from '@/lib/local-trades';
import { soldShares } from '@/lib/true-return/sold-shares';

vi.mock('server-only', () => ({}));

type Row = Record<string, unknown>;
/** A small database: what each table answers, the table that fails, and every question asked of it. */
const db = vi.hoisted(() => ({ user: 'owner' as string | null, tables: {} as Record<string, Row[]>, fails: '', asked: [] as Array<{ table: string; filters: string[] }> }));
function table(name: string) {
  const filters: string[] = [];
  const note = (words: string) => (filters.push(words), query);
  let columns: string[] = [];
  /** As the database answers: only the columns asked for. */
  const asked = (row: Row): Row => Object.fromEntries(Object.entries(row).filter(([column]) => columns.includes(column)));
  const query = {
    select: (list: string) => ((columns = list.split(', ')), query),
    eq: (column: string, value: unknown) => note(`${column}=${String(value)}`),
    is: (column: string, value: unknown) => note(`${column} is ${String(value)}`),
    gt: (column: string, value: unknown) => note(`${column}>${String(value)}`),
    gte: (column: string, value: unknown) => note(`${column}>=${String(value)}`),
    order: () => query,
    range: async (from: number) => {
      if (from === 0) db.asked.push({ table: name, filters });
      return db.fails === name ? { data: null, error: { code: '57014' } } : { data: from === 0 ? (db.tables[name] ?? []).map(asked) : [], error: null };
    },
  };
  return query;
}
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null } }) }, from: table }),
}));

vi.mock('@/lib/market/corporate-actions', () => ({ readHoldingActions: async () => ({}) }));
vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));
vi.mock('@/lib/market/daily-closes', () => ({ readDailyCloses: async () => null }));

/** The trades as they reach the shared sum. */
const handed = vi.hoisted(() => ({ logs: [] as LocalTradeLog[] }));
vi.mock('@/lib/true-return/sold-lots', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/true-return/sold-lots')>();
  const everySale: typeof real.everySale = (logs, ...rest) => {
    handed.logs = logs;
    return real.everySale(logs, ...rest);
  };
  return { ...real, everySale };
});

const { readGoalSales } = await import('@/lib/goal-colour-read');

const TODAY = '2027-06-30';
/** Made-up shares. 50 of KEST.AX bought for A$4,500 and sold for A$4,000, as a broker's file listed it. */
const lot = { id: 'lot-1', symbol: 'KEST.AX', currency: 'AUD', quantity: 50, bought_on: '2026-01-10', cost: 4500, sold_on: '2027-06-20', proceeds: 4000, trade_number: null, fingerprint: '2027-06-20|KEST.AX|sell|50|80|1', piece: 1, created_at: '2027-06-21T01:00:00Z' };
/** 10 of TST9 sold at 20, recorded in Ask with a 9.95 fee: 200 less 9.95 came in. */
const log = { id: 'log-1', symbol: 'TST9', side: 'sell', notional_value: 200, quantity_delta: -10, fill_price: 20, cash_delta: 190.05, fee: 9.95, status: 'applied', source: 'chat', created_at: '2027-06-18T03:00:00Z', undone_at: null, currency: 'USD', traded_on: '2027-06-18' };
const noSplits = (symbols: string[]) => Object.fromEntries(symbols.map((symbol) => [symbol, { currency: null, dividends: [], splits: [], readAt: '2027-06-30T00:00:00Z', closes: {} }]));
const splitsAsked: string[][] = [];
const readers = (retired: string[] = []) => ({
  splits: async (symbols: string[]) => {
    splitsAsked.push(symbols);
    return noSplits(symbols);
  },
  retired: async (symbol: string) => retired.includes(symbol),
});

beforeEach(() => {
  Object.assign(db, { user: 'owner', tables: {}, fails: '', asked: [] });
  splitsAsked.length = 0;
});

describe('the sales read for the goal card’s colour', () => {
  it('reads the reader’s own sales of the past months from both places they are kept', async () => {
    await readGoalSales(TODAY, readers());
    const since = salesSince(TODAY);
    expect(db.asked).toEqual(expect.arrayContaining([
      { table: 'sold_lots', filters: ['user_id=owner', 'source=import', 'undone_at is null', `sold_on>${since}`] },
      { table: 'user_trade_logs', filters: expect.arrayContaining(['user_id=owner', 'status=applied', 'side=sell']) },
    ]));
    expect(db.asked).toHaveLength(2);
  });

  it('counts from the day it is given, for a path that goes back further', async () => {
    db.tables.user_trade_logs = [{ ...log, traded_on: '2025-04-01', created_at: '2025-04-01T03:00:00Z' }];
    const from = await readGoalSales(TODAY, readers(), '2025-03-01');
    expect(db.asked).toEqual(expect.arrayContaining([{ table: 'sold_lots', filters: expect.arrayContaining(['sold_on>2025-03-01']) }]));
    expect(from?.leftOut).toHaveLength(1);
    expect(splitsAsked).toEqual([['TST9']]);
    // Every sale in Ask is read, for its part of the buying fee. One from before the months is neither counted nor named, and no split is asked for.
    splitsAsked.length = 0;
    expect(await readGoalSales(TODAY, readers())).toEqual({ parcels: [], leftOut: [], kept: {} });
    expect(splitsAsked).toEqual([]);
  });

  it('is no sales, and asks for no splits, when none is kept', async () => {
    expect(await readGoalSales(TODAY, readers())).toEqual({ parcels: [], leftOut: [], kept: {} });
    expect(splitsAsked).toEqual([]);
  });

  it('counts a sale a broker’s file listed, with what was paid and what it brought in', async () => {
    db.tables.sold_lots = [lot];
    const sold = await readGoalSales(TODAY, readers());
    expect(sold?.parcels).toMatchObject([{ symbol: 'KEST.AX', currency: 'AUD', shares: 50, sharesToday: 50, boughtOn: '2026-01-10', cost: 4500, soldOn: '2027-06-20', worth: 4000 }]);
    expect(sold?.leftOut).toEqual([]);
    expect(splitsAsked).toEqual([['KEST.AX']]);
  });

  it('leaves out a sale recorded in Ask with nothing saved of the holding it came off, and names it', async () => {
    db.tables.user_trade_logs = [log];
    const sold = await readGoalSales(TODAY, readers());
    expect(sold?.parcels).toEqual([]);
    expect(sold?.leftOut.map((sale) => [sale.symbol, sale.soldOn])).toContainEqual(['TST9', '2027-06-18']);
  });

  it('hands on the fee of a sale recorded in Ask, so what it brought in is never counted too high', async () => {
    // The database gives an amount as a number or as text.
    db.tables.user_trade_logs = [{ ...log, fee: '9.95' }, { ...log, id: 'log-2', fee: 0, cash_delta: 200 }];
    await readGoalSales(TODAY, readers());
    expect(handed.logs.map((sale) => sale.fee)).toEqual([9.95, 0]);
    for (const sale of handed.logs) expect(sale.notional_value - sale.fee!).toBeCloseTo(sale.cash_delta, 9);
    // With the holding it came off beside it, 10 bought at 15: 190.05 came in for 150 paid, a gain of 40.05 and not 50.
    const before = { symbol: 'TST9', quantity: 10, averageBuyPrice: 15, purchaseDate: '2027-01-04' };
    const { parcels } = soldShares([{ ...handed.logs[0]!, holding_before: before, holding_after: null }], [], { TST9: { splits: [], closes: {} } }, TODAY);
    expect(parcels).toHaveLength(1);
    expect(parcels[0]!.cost).toBe(150);
    expect(parcels[0]!.worth).toBeCloseTo(190.05, 9);
  });

  it('never asks for the history of a share Lyra no longer covers, and leaves its sale out', async () => {
    db.tables.sold_lots = [lot];
    const sold = await readGoalSales(TODAY, readers(['KEST.AX']));
    expect(splitsAsked).toEqual([[]]);
    expect(sold?.parcels).toEqual([]);
    expect(sold?.leftOut.map((sale) => sale.symbol)).toEqual(['KEST.AX']);
  });

  it.each(['sold_lots', 'user_trade_logs'])('is not "no sales" when %s could not be read', async (failing) => {
    db.fails = failing;
    expect(await readGoalSales(TODAY, readers())).toBeNull();
  });

  it('is not "no sales" for someone signed out', async () => {
    db.user = null;
    expect(await readGoalSales(TODAY, readers())).toBeNull();
    expect(db.asked).toEqual([]);
  });
});
