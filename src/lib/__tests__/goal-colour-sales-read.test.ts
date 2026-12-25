// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { salesSince } from '@/lib/goal-colour';

vi.mock('server-only', () => ({}));

type Row = Record<string, unknown>;
/** A small database: what each table answers, the table that fails, and every question asked of it. */
const db = vi.hoisted(() => ({ user: 'owner' as string | null, tables: {} as Record<string, Row[]>, fails: '', asked: [] as Array<{ table: string; filters: string[] }> }));
function table(name: string) {
  const filters: string[] = [];
  const note = (words: string) => (filters.push(words), query);
  const query = {
    select: () => query,
    eq: (column: string, value: unknown) => note(`${column}=${String(value)}`),
    is: (column: string, value: unknown) => note(`${column} is ${String(value)}`),
    gt: (column: string, value: unknown) => note(`${column}>${String(value)}`),
    gte: (column: string, value: unknown) => note(`${column}>=${String(value)}`),
    order: () => query,
    range: async (from: number) => {
      if (from === 0) db.asked.push({ table: name, filters });
      return db.fails === name ? { data: null, error: { code: '57014' } } : { data: from === 0 ? (db.tables[name] ?? []) : [], error: null };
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

const { readGoalSales } = await import('@/lib/goal-colour-read');

const TODAY = '2027-06-30';
/** Made-up shares. 50 of KEST.AX bought for A$4,500 and sold for A$4,000, as a broker's file listed it. */
const lot = { id: 'lot-1', symbol: 'KEST.AX', currency: 'AUD', quantity: 50, bought_on: '2026-01-10', cost: 4500, sold_on: '2027-06-20', proceeds: 4000, trade_number: null, fingerprint: '2027-06-20|KEST.AX|sell|50|80|1', piece: 1, created_at: '2027-06-21T01:00:00Z' };
/** 10 of TST9 sold at 20, recorded in Ask. */
const log = { id: 'log-1', symbol: 'TST9', side: 'sell', notional_value: 200, quantity_delta: -10, fill_price: 20, cash_delta: 200, status: 'applied', source: 'chat', created_at: '2027-06-18T03:00:00Z', undone_at: null, currency: 'USD', traded_on: '2027-06-18' };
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

  it('reads from the day it is given, for a path that goes back further', async () => {
    await readGoalSales(TODAY, readers(), '2025-03-01');
    expect(db.asked).toEqual(expect.arrayContaining([
      { table: 'sold_lots', filters: expect.arrayContaining(['sold_on>2025-03-01']) },
      { table: 'user_trade_logs', filters: expect.arrayContaining(['created_at>=2025-02-28T00:00:00Z']) },
    ]));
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

  it('leaves out a sale recorded in Ask, which does not say which purchase it used, and names it', async () => {
    db.tables.user_trade_logs = [log];
    const sold = await readGoalSales(TODAY, readers());
    expect(sold?.parcels).toEqual([]);
    expect(sold?.leftOut.map((sale) => [sale.symbol, sale.soldOn])).toContainEqual(['TST9', '2027-06-18']);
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
