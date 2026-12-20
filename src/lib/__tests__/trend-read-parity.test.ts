/**
 * Live half of the trend and plain-read parity contract. contracts/trend-read-vectors.json holds daily bars and a
 * fixed clock; the worker gives each case's trend state, band and read from them (tests/test_trend_read_parity.py),
 * and the live daily engine must give the same from the same bars. A stored row then carries the worker's answers
 * to the page unchanged (data.ts), so a live row and a stored row with the same facts say the same thing.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildLiveSignal } from '@/lib/live-signals';
import { latestSignals, type SignalRecord } from '@/lib/data';
import { isTrendState, macdStateOf, plainReadOf, trendStateOf } from '@/lib/engine-read';
import type { SignalStatus, TrendState } from '@/types/scanner';

vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));

interface Vectors {
  clock: string;
  stamps: number[];
  cases: Array<{
    id: string;
    symbol: string;
    expect: { trend_state: TrendState; macd_state: string; signal_status: SignalStatus; plain_read: string[] };
    bars: Array<[number, number, number, number, number]>;
  }>;
}

const VECTORS = JSON.parse(readFileSync(new URL('../../../contracts/trend-read-vectors.json', import.meta.url), 'utf8')) as Vectors;

/** The case's bars as Yahoo's daily chart answer, with no trading period, so each bar is judged by its own stamp. */
function yahoo(bars: Vectors['cases'][number]['bars']) {
  const column = (k: number) => bars.map((bar) => bar[k]!);
  return {
    chart: {
      result: [
        {
          timestamp: VECTORS.stamps,
          meta: { currency: 'USD', exchangeTimezoneName: 'America/New_York' },
          indicators: { quote: [{ open: column(0), high: column(1), low: column(2), close: column(3), volume: column(4) }] },
        },
      ],
    },
  };
}

describe('the live daily engine gives the worker\'s answers on the shared bars', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(VECTORS.clock));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('covers every trend state', () => {
    expect(new Set(VECTORS.cases.map((c) => c.expect.trend_state))).toEqual(
      new Set(['short_term_recovery', 'above_long_trend', 'near_long_trend', 'below_long_trend', 'broken_trend']),
    );
  });

  it.each(VECTORS.cases.map((c) => [c.id, c] as const))('%s', async (_id, vector) => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, headers: new Headers(), json: async () => yahoo(vector.bars) })));
    const row = await buildLiveSignal(vector.symbol);
    expect(row).not.toBeNull();
    // Scored on the newest bar: its session closed before the fixed clock.
    expect(row!.priceFinal).toBe(true);
    expect(row!.trendState).toBe(vector.expect.trend_state);
    expect(row!.status).toBe(vector.expect.signal_status);
    expect(row!.explanation?.plainRead).toEqual(vector.expect.plain_read);
  });
});

describe('a stored row carries the worker\'s answers to the page', () => {
  const record = (rawPayload: Record<string, unknown>, explanation: Record<string, unknown>): SignalRecord => ({
    symbol: 'TRDA',
    timeframe: '1h',
    candle_time: '2026-12-11T20:00:00Z',
    signal_score: 65,
    signal_type: 'momentum_recovery_v1',
    signal_status: 'watchlist_setup',
    previous_signal_score: 60,
    signal_score_delta: 5,
    action_state: 'watch',
    lifecycle_state: 'continuing',
    explanation,
    raw_payload: rawPayload,
  });

  it('keeps the stored trend state and read', () => {
    const read = ['Beaten down and starting to turn.', 'Momentum is improving but has not confirmed.', 'It sits 6% above its 60-bar low.'];
    const [row] = latestSignals([record({ close: 100, trend_state: 'below_long_trend' }, { triggered_because: [], plain_read: read })], []);
    expect(row!.trendState).toBe('below_long_trend');
    expect(row!.explanation.plainRead).toEqual(read);
  });

  it('leaves an older row without them, and never takes a word it does not know as a state', () => {
    const [older] = latestSignals([record({ close: 100 }, { triggered_because: [] })], []);
    expect(older!.trendState).toBeNull();
    expect(older!.explanation.plainRead).toBeUndefined();
    const [odd] = latestSignals([record({ close: 100, trend_state: 'uptrend' }, {})], []);
    expect(odd!.trendState).toBeNull();
  });
});

describe('the rules themselves (ports of derived_features.py and plain_read.py)', () => {
  it('ranks the trend ladder as the worker does', () => {
    expect(trendStateOf(null, 10, 10, 10)).toBe('broken_trend');
    expect(trendStateOf(105, 104, 105, 90)).toBe('short_term_recovery');
    expect(trendStateOf(120, 130, 130, 100)).toBe('above_long_trend');
    expect(trendStateOf(96, 100, 100, 100)).toBe('near_long_trend');
    expect(trendStateOf(92, 100, 100, 100)).toBe('below_long_trend');
    expect(trendStateOf(80, 85, 85, 100)).toBe('broken_trend');
    // No 200 average yet (under 200 bars): the worker calls it broken.
    expect(trendStateOf(100, 100, 100, null)).toBe('broken_trend');
    expect(isTrendState('near_long_trend')).toBe(true);
    expect(isTrendState('uptrend')).toBe(false);
  });

  it('reads the MACD state as the worker does: a cross first, then the histogram', () => {
    expect(macdStateOf(1, 0.5, 0.4, 0.5, 0.5, 0.2)).toBe('bullish_cross');
    expect(macdStateOf(0.4, 0.5, 0.6, 0.5, -0.1, -0.2)).toBe('bearish_cross');
    expect(macdStateOf(-1, -0.8, -1.1, -0.9, -0.2, 0.05)).toBe('bearish_but_improving');
    expect(macdStateOf(1, 0.8, 1.1, 0.8, 0.2, -0.05)).toBe('weakening');
    expect(macdStateOf(1, 0.8, 1.1, 0.8, 0.2, 0)).toBe('neutral');
  });

  it('writes the read with the worker\'s words, rounding half up, and leaves out what it does not hold', () => {
    expect(plainReadOf({ status: 'watchlist_setup', macdState: 'bearish_but_improving', distanceFromLow: 6.2, daily: true })).toEqual([
      'Beaten down and starting to turn.',
      'Momentum is improving but has not confirmed.',
      'It sits 6% above its 60-day low.',
    ]);
    expect(plainReadOf({ status: 'no_signal', macdState: null, distanceFromLow: 6.5, daily: false })).toEqual([
      'No setup here right now.',
      'It sits 7% above its 60-bar low.',
    ]);
    expect(plainReadOf({ status: 'no_signal', macdState: 'neutral', distanceFromLow: 0.4, daily: true })).toEqual([
      'No setup here right now.',
      'It sits at its 60-day low.',
    ]);
    expect(plainReadOf({ status: 'overextended', macdState: 'neutral', distanceFromLow: Number.NaN, daily: true })).toEqual([]);
  });
});
