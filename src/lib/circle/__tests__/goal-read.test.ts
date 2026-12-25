/** The figures behind the goal message. Every holding and amount is made up. */
import { describe, expect, it } from 'vitest';
import type { ContextCard } from '@/lib/ai/context-card';
import type { SavedGoal } from '@/lib/goal-input';
import { pathValueOn } from '@/lib/goal';
import { fakeSupabase, type Row } from '@/lib/notifications/__tests__/fake-supabase';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { closingDay, readGoalIdeaRows, readStanding } from '../goal-read';

const plan: SavedGoal = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 1_000, startDate: '2026-12-01', monthlyAddition: 0, additionDay: 1, currency: 'AUD' };
const bar = (symbol: string, candle_time: string, close: number) => ({ symbol, candle_time, close, timeframe: '1h' });
const CLOSE_23 = '2026-12-23T20:30:00.000Z';
const CLOSE_22 = '2026-12-22T20:30:00.000Z';

/** Ten shares at US$100, worth A$150 each, closed on 23 Dec after US$98 the day before. */
const holding = (change: Row = {}) => ({ symbol: 'HLSX', quantity: 10, value: 1_500, price: 100, priceAsOf: CLOSE_23, ...change });
const lot = (change: Row = {}) => ({ user_id: '1', symbol: 'HLSX', quantity: 10, purchase_date: '2026-11-01', created_at: '2026-11-02T00:00:00Z', is_active: true, ...change });
function standing({ holdings = [holding()] as Row[] | null, lots = [lot()], bars = [bar('HLSX', CLOSE_23, 100), bar('HLSX', CLOSE_22, 98)], cash = 200 as number | null, currency = 'AUD', source = 'yfinance' as string | null } = {}) {
  const client = fakeSupabase({ portfolio_positions: lots, operator_profiles: [{ user_id: '1', cash_available: cash }], stock_indicators: bars }) as unknown as SupabaseLike;
  return readStanding({ client, card: async () => ({ holdings, currency }) as unknown as ContextCard }, '1', plan, '2026-12-24', source);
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
    const whole = fakeSupabase({ stock_tickers: [], insider_buys: [], fundamental_snapshots: [], company_events: [], signal_outcomes: [], stock_signals: [], stock_candles: [] });
    return { from: (table: string) => (table === broken ? refused : whole.from(table)) } as unknown as SupabaseLike;
  };

  it('is unknown, not empty, for a part that could not be read', async () => {
    const at = Date.parse('2026-12-23T23:02:00Z');
    const good = await readGoalIdeaRows(failing('none'), at, '2026-12-24');
    expect(good).toMatchObject({ insiders: [], earnings: [], outcomes: [], companies: [] });
    for (const [table, part] of [['insider_buys', 'insiders'], ['company_events', 'earnings'], ['signal_outcomes', 'outcomes'], ['stock_tickers', 'companies'], ['fundamental_snapshots', 'fundamentals']] as const) {
      const read = await readGoalIdeaRows(failing(table), at, '2026-12-24');
      expect(read[part], table).toBeNull();
    }
  });

  it('is not read at a weekend', async () => {
    expect(await readGoalIdeaRows(failing('none'), Date.parse('2026-12-25T23:02:00Z'), '2026-12-26')).toMatchObject({ insiders: null, scans: null });
  });
});
