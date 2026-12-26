/** The figures behind the goal message. Every holding and amount is made up. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContextCard } from '@/lib/ai/context-card';
import type { SavedGoal } from '@/lib/goal-input';
import { pathValueOn } from '@/lib/goal';
import { fakeSupabase, type Row } from '@/lib/notifications/__tests__/fake-supabase';
import type { SupabaseLike } from '@/lib/subscribe-store';
import type { CompanyQuarters } from '@/lib/sec/read';
import { goalIdeas } from '../goal-ideas';
import { closingDay, readGoalIdeaRows, readStanding } from '../goal-read';

const { kept } = vi.hoisted(() => ({ kept: vi.fn() }));
vi.mock('@/lib/sec/read', () => ({ keptQuartersOrThrow: kept }));
beforeEach(() => {
  kept.mockReset().mockResolvedValue(null);
});

const plan: SavedGoal = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 1_000, startDate: '2026-12-01', monthlyAddition: 0, additionDay: 1, currency: 'AUD' };
const bar = (symbol: string, candle_time: string, close: number) => ({ symbol, candle_time, close, timeframe: '1h', source: 'yfinance' });
const CLOSE_23 = '2026-12-23T20:30:00.000Z';
const CLOSE_22 = '2026-12-22T20:30:00.000Z';

/** Ten shares at US$100, worth A$150 each, closed on 23 Dec after US$98 the day before. */
const holding = (change: Row = {}) => ({ symbol: 'HLSX', quantity: 10, value: 1_500, price: 100, priceAsOf: CLOSE_23, ...change });
const lot = (change: Row = {}) => ({ user_id: '1', symbol: 'HLSX', quantity: 10, purchase_date: '2026-11-01', created_at: '2026-11-02T00:00:00Z', is_active: true, ...change });
function standing({ holdings = [holding()] as Row[] | null, lots = [lot()], bars = [bar('HLSX', CLOSE_23, 100), bar('HLSX', CLOSE_22, 98)], cash = 200 as number | null, currency = 'AUD', source = 'yfinance' as string | null, goal = plan } = {}) {
  const client = fakeSupabase({ portfolio_positions: lots, operator_profiles: [{ user_id: '1', cash_available: cash }], stock_indicators: bars }) as unknown as SupabaseLike;
  return readStanding({ client, card: async () => ({ holdings, currency }) as unknown as ContextCard }, '1', goal, '2026-12-24', source);
}

describe('the reader’s total against their path', () => {
  it('is their shares at the last close and their cash, with the day it closed', async () => {
    const read = await standing();
    expect(read).toMatchObject({ source: 'Yahoo Finance', on: '2026-12-23' });
    expect(read!.difference).toBeCloseTo(1_700 - pathValueOn(plan, '2026-12-23')!, 5);
    // Ten shares, US$2 each, at A$1.50 to the dollar.
    expect(read!.dayChange).toBeCloseTo(30, 5);
  });

  it('is not given at all when any part of it is missing', async () => {
    expect(await standing({ holdings: null })).toBeNull();
    expect(await standing({ holdings: [holding({ value: null })] })).toBeNull();
    expect(await standing({ currency: 'USD' })).toBeNull();
    expect(await standing({ source: null })).toBeNull();
    // The card stopped short of a holding they have.
    expect(await standing({ lots: [lot(), lot({ symbol: 'QLGT' })] })).toBeNull();
  });

  it('uses the last close, never a price from the middle of a day', async () => {
    const read = await standing({ holdings: [holding({ value: 1_650, price: 110, priceAsOf: '2026-12-24T15:30:00.000Z' })], bars: [bar('HLSX', '2026-12-24T15:30:00.000Z', 110), bar('HLSX', CLOSE_23, 100), bar('HLSX', CLOSE_22, 98)] });
    expect(read).toMatchObject({ on: '2026-12-23' });
    expect(read!.difference).toBeCloseTo(1_700 - pathValueOn(plan, '2026-12-23')!, 5);
  });

  it('gives no day\'s change when money went in, a day is missing or the price looks split', async () => {
    const change = async (over: Parameters<typeof standing>[0]) => (await standing(over))!.dayChange;
    expect(await change({ lots: [lot({ purchase_date: '2026-12-23' })] })).toBeNull();
    expect(await change({ lots: [lot({ purchase_date: null, created_at: '2026-12-23T01:00:00Z' })] })).toBeNull();
    expect(await change({ bars: [bar('HLSX', CLOSE_23, 100), bar('HLSX', '2026-12-21T20:30:00.000Z', 98)] })).toBeNull();
    expect(await change({ bars: [bar('HLSX', CLOSE_23, 100), bar('HLSX', CLOSE_22, 400)] })).toBeNull();
  });

  it('is the cash alone when they hold no shares, and unknown when they entered none', async () => {
    expect(await standing({ holdings: [], lots: [] })).toMatchObject({ cashOnly: true, dayChange: null });
    expect(await standing({ holdings: [], lots: [], cash: null })).toBeNull();
  });

  it('says when no cash is saved, and counts a saved nought as a figure', async () => {
    const none = await standing({ cash: null });
    expect(none).toMatchObject({ noCash: true });
    expect(none!.difference).toBeCloseTo(1_500 - pathValueOn(plan, '2026-12-23')!, 5);
    expect(await standing({ cash: 0 })).not.toHaveProperty('noCash');
    expect(await standing()).not.toHaveProperty('noCash');
  });
});

describe('a goal that is an amount alone', () => {
  const goal: SavedGoal = { ...plan, targetValue: 3_400, targetDate: null, startAmount: 0, startDate: '2026-12-24' };

  it('is told as how much of it they have, never as ahead or behind', async () => {
    const read = await standing({ goal });
    expect(read).toMatchObject({ status: 'no_path', difference: null });
    expect(read!.progress).toBeCloseTo(50, 5);
    expect(await standing({ goal: { ...goal, targetValue: 1_700 } })).toMatchObject({ status: 'reached' });
    expect(await standing({ goal, holdings: [], lots: [] })).toMatchObject({ status: 'no_path', cashOnly: true });
  });
});

describe('the day an hourly price closed its market', () => {
  it('is the last bar of the session, on a short day too', () => {
    expect(closingDay('HLSX', CLOSE_23)).toBe('2026-12-23');
    expect(closingDay('HLSX', '2026-12-23T18:30:00Z')).toBeNull();
    // Wall Street shuts at 1pm on Christmas Eve, and the ASX at 2:10pm.
    expect(closingDay('HLSX', '2026-12-24T17:30:00Z')).toBe('2026-12-24');
    expect(closingDay('HBL.AX', '2026-12-23T04:00:00Z')).toBe('2026-12-23');
    expect(closingDay('HBL.AX', '2026-12-23T03:00:00Z')).toBeNull();
    expect(closingDay('HBL.AX', '2026-12-24T03:00:00Z')).toBe('2026-12-24');
  });
});

describe('what a company is chosen from', () => {
  /** Answers as the database does when a read fails: with an error, never a throw. */
  const refused: unknown = new Proxy({}, { get: (_target, key, self) => (key === 'then' ? (answer: (value: unknown) => void) => answer({ data: null, error: { message: 'unreadable' } }) : () => self) });
  const failing = (broken: string) => {
    const whole = fakeSupabase({ stock_tickers: [], insider_buys: [], signal_outcomes: [], stock_signals: [], stock_candles: [] });
    return { from: (table: string) => (table === broken ? refused : whole.from(table)) } as unknown as SupabaseLike;
  };

  it('is unknown, not empty, for a part that could not be read', async () => {
    const at = Date.parse('2026-12-23T23:02:00Z');
    const good = await readGoalIdeaRows(failing('none'), at, '2026-12-24');
    expect(good).toMatchObject({ insiders: [], sales: [], earnings: [], outcomes: [], companies: [] });
    for (const [table, part] of [['insider_buys', 'insiders'], ['signal_outcomes', 'outcomes'], ['stock_tickers', 'companies']] as const) {
      const read = await readGoalIdeaRows(failing(table), at, '2026-12-24');
      expect(read[part], table).toBeNull();
    }
  });

  const figure = (value: number, filed: string) => ({ value, filed, form: '10-Q', accession: `made-up-${filed}` });
  const quarter = (periodEnd: string, sales: unknown) => ({ periodEnd, sales });
  const read = (quarters: unknown[], newestEnd = '2026-10-31') => ({ readAt: '2026-12-23T00:00:00Z', cik: 1, quarters, newestEnd }) as unknown as CompanyQuarters;
  const YEAR_BEFORE = quarter('2025-10-31', figure(100, '2025-12-05'));
  const salesOf = async (quarters: CompanyQuarters | null) => {
    kept.mockResolvedValue(quarters);
    const client = fakeSupabase({ stock_tickers: [], signal_outcomes: [], stock_signals: [], stock_candles: [], insider_buys: [{ symbol: 'hlsx', filed_on: '2026-12-21', accession: '1' }] }) as unknown as SupabaseLike;
    return (await readGoalIdeaRows(client, Date.parse('2026-12-23T23:02:00Z'), '2026-12-24')).sales;
  };

  it('has the newest quarter filed with the SEC against the year before, and looks up only a company with something new', async () => {
    const [row, ...rest] = (await salesOf(read([YEAR_BEFORE, quarter('2026-10-31', figure(114, '2026-12-04'))])))!;
    expect(rest).toHaveLength(0);
    expect(row).toMatchObject({ symbol: 'HLSX', quarterTo: '2026-10-31', source: 'SEC 10-Q', filed: '2026-12-04' });
    expect(row!.growth).toBeCloseTo(14, 5);
    expect(kept.mock.calls).toEqual([['HLSX']]);
  });

  it('is unknown, not empty, when the kept sales of any one company cannot be read, so no company is chosen', async () => {
    kept.mockRejectedValue(new Error('upstash 500'));
    const client = fakeSupabase({ stock_tickers: [], signal_outcomes: [], stock_signals: [], stock_candles: [], insider_buys: [{ symbol: 'HLSX', filed_on: '2026-12-21', accession: '1' }] }) as unknown as SupabaseLike;
    const all = await readGoalIdeaRows(client, Date.parse('2026-12-23T23:02:00Z'), '2026-12-24');
    expect(all.insiders).toHaveLength(1);
    expect(all.sales).toBeNull();
    expect(goalIdeas(all)).toBeNull();
  });

  it('has no sales it cannot compare: none kept, a newer quarter unread, or either figure restated', async () => {
    const newest = figure(114, '2026-12-04');
    expect(await salesOf(null)).toEqual([]);
    expect(await salesOf(read([YEAR_BEFORE, quarter('2026-10-31', newest)], '2027-01-31'))).toEqual([]);
    expect(await salesOf(read([YEAR_BEFORE, quarter('2026-10-31', null)]))).toEqual([]);
    expect(await salesOf(read([quarter('2025-10-31', { ...figure(100, '2025-12-05'), revisions: [figure(90, '2026-12-04')] }), quarter('2026-10-31', newest)]))).toEqual([]);
  });

  describe('the price a month before', () => {
    const MONTH_AGO = '2026-11-23T20:30:00.000Z';
    const scan = (symbol: string, candle_time: string, signal_status: string) => ({ symbol, candle_time, signal_status, signal_score: 80, timeframe: '1h', raw_payload: { close: 118 } });
    const tables = (candles: Row[]) => ({
      stock_tickers: [], signal_outcomes: [], insider_buys: [],
      // As the table is a month on: the old row is kept for some names only, and holds no price.
      stock_signals: [scan('HLSX', CLOSE_23, 'strong_setup'), scan('QLGT', CLOSE_23, 'neutral'), scan('HLSX', CLOSE_22, 'neutral'), { ...scan('QLGT', MONTH_AGO, 'strong_setup'), raw_payload: null }],
      stock_candles: candles,
    });
    const at = Date.parse('2026-12-23T23:02:00Z');

    it('reads one close a day from that bar to the last, for the line of the run', async () => {
      const candles = [
        bar('HLSX', MONTH_AGO, 106.67),
        // The middle of a day is not a close, and the last bar of a day wins.
        bar('HLSX', '2026-11-24T19:30:00.000Z', 108),
        bar('HLSX', '2026-11-24T20:30:00.000Z', 109),
        { ...bar('HLSX', '2026-11-25T20:30:00.000Z', 1), source: 'finnhub' },
        { ...bar('HLSX', '2026-11-27T20:30:00.000Z', 2), timeframe: '1d' },
        bar('HLSX', CLOSE_23, 118),
        // Nothing new about this one, so it is not read.
        bar('QLGT', MONTH_AGO, 50),
        bar('QLGT', CLOSE_23, 55),
      ];
      const { closes } = await readGoalIdeaRows(fakeSupabase(tables(candles)) as unknown as SupabaseLike, at, '2026-12-24');
      expect([...closes!].sort((a, b) => a.on.localeCompare(b.on))).toEqual([
        { symbol: 'HLSX', on: '2026-11-23', close: 106.67 },
        { symbol: 'HLSX', on: '2026-11-24', close: 109 },
        { symbol: 'HLSX', on: '2026-12-23', close: 118 },
      ]);
    });

    it('has no closes for a line when there is no price a month before', async () => {
      const { month, closes } = await readGoalIdeaRows(fakeSupabase(tables([bar('HLSX', CLOSE_23, 118)])) as unknown as SupabaseLike, at, '2026-12-24');
      expect(month).toEqual([]);
      expect(closes).toBeNull();
    });

    it('is read from the stored hourly prices, for the companies with something new and no others', async () => {
      const candles = [bar('HLSX', CLOSE_23, 118), bar('HLSX', MONTH_AGO, 106.67), bar('QLGT', MONTH_AGO, 50), bar('HLSX', '2026-11-23T19:30:00.000Z', 105), bar('HLSX', '2026-11-24T20:30:00.000Z', 109), { ...bar('HLSX', MONTH_AGO, 1), timeframe: '1d' }];
      const { month } = await readGoalIdeaRows(fakeSupabase(tables(candles)) as unknown as SupabaseLike, at, '2026-12-24');
      expect(month).toEqual([{ symbol: 'HLSX', candle_time: MONTH_AGO, signal_status: '', signal_score: null, raw_payload: { close: 106.67 } }]);
    });

    it('is never a stale price or one from another source: the run is then not told', async () => {
      const month = async (candles: Row[]) => (await readGoalIdeaRows(fakeSupabase(tables(candles)) as unknown as SupabaseLike, at, '2026-12-24')).month;
      // The newest stored price is from six days before the day wanted, and then from the wanted day but after the bar.
      expect(await month([bar('HLSX', CLOSE_23, 118), bar('HLSX', '2026-11-17T20:30:00.000Z', 90)])).toEqual([]);
      // Five days back is a long weekend, and is still told with its own day.
      expect(await month([bar('HLSX', CLOSE_23, 118), bar('HLSX', '2026-11-19T20:30:00.000Z', 101)])).toMatchObject([{ candle_time: '2026-11-19T20:30:00.000Z', raw_payload: { close: 101 } }]);
      for (const source of ['finnhub', null, 'another']) expect(await month([bar('HLSX', CLOSE_23, 118), { ...bar('HLSX', MONTH_AGO, 106.67), source }]), String(source)).toEqual([]);
      expect(await month([bar('HLSX', CLOSE_23, 118), bar('HLSX', MONTH_AGO, 0)])).toEqual([]);
      // Today's prices come from a source this message does not tell, so none is told for a month ago either.
      expect(await month([{ ...bar('HLSX', CLOSE_23, 118), source: 'finnhub' }, { ...bar('HLSX', MONTH_AGO, 106.67), source: 'finnhub' }])).toEqual([]);
    });

    it('is empty when no price is stored that far back', async () => {
      expect((await readGoalIdeaRows(fakeSupabase(tables([bar('HLSX', CLOSE_22, 116)])) as unknown as SupabaseLike, at, '2026-12-24')).month).toEqual([]);
    });

    it('is unknown, never empty, when the prices or their source could not be read, so that no company is chosen without its run', async () => {
      const good = [bar('HLSX', CLOSE_23, 118), bar('HLSX', MONTH_AGO, 106.67)];
      const whole = fakeSupabase(tables(good));
      // The whole table of prices is refused.
      const broken = { from: (table: string) => (table === 'stock_candles' ? refused : whole.from(table)) } as unknown as SupabaseLike;
      expect(await readGoalIdeaRows(broken, at, '2026-12-24')).toMatchObject({ month: null, priceSource: null });
      // Only the first read of it, the one for the source, is refused: the month-old price is there to be read.
      let asked = 0;
      const first = { from: (table: string) => (table === 'stock_candles' && asked++ === 0 ? refused : whole.from(table)) } as unknown as SupabaseLike;
      const read = await readGoalIdeaRows(first, at, '2026-12-24');
      expect(asked).toBeGreaterThan(0);
      expect(read).toMatchObject({ month: null, priceSource: null });
      expect(goalIdeas(read)).toBeNull();
      // The newest price has no source on it: the same.
      expect((await readGoalIdeaRows(fakeSupabase(tables([{ ...good[0]!, source: null }, good[1]!])) as unknown as SupabaseLike, at, '2026-12-24')).month).toBeNull();
      // Only the month-old read is refused, with the source read.
      asked = 0;
      const later = { from: (table: string) => (table === 'stock_candles' && asked++ > 0 ? refused : whole.from(table)) } as unknown as SupabaseLike;
      expect(await readGoalIdeaRows(later, at, '2026-12-24')).toMatchObject({ month: null, priceSource: 'yfinance' });
    });
  });

  it('is not read at a weekend', async () => {
    expect(await readGoalIdeaRows(failing('none'), Date.parse('2026-12-25T23:02:00Z'), '2026-12-26')).toMatchObject({ insiders: null, scans: null });
  });
});
