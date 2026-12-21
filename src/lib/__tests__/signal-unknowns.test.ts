/**
 * A score, a previous score or a score part the engine did not store is null on the row - never a 0
 * score, never "no change since the last scan", never a 0 bar - so every reader has to say so.
 */
import { describe, expect, it } from 'vitest';
import { latestSignals, type SignalRecord } from '../data';

const PARTS = { rsi_score: 20, macd_score: 25, price_location_score: 10, trend_score: 3, volume_score: 2 };

function record(over: Partial<Record<keyof SignalRecord, unknown>> = {}, payload: Record<string, unknown> = PARTS): SignalRecord {
  return {
    symbol: 'NVDA',
    timeframe: '1h',
    candle_time: '2026-12-09T21:00:00Z',
    signal_score: 60,
    signal_type: 'momentum_recovery_v1',
    signal_status: 'watchlist_setup',
    previous_signal_score: 54,
    signal_score_delta: 6,
    action_state: 'watch',
    lifecycle_state: 'upgraded',
    explanation: null,
    raw_payload: payload,
    ...over,
  } as SignalRecord;
}

describe('unknowns stay unknown on the radar row', () => {
  it('keeps a missing score null instead of reading it as 0, with no change beside it', () => {
    const [row] = latestSignals([record({ signal_score: null })], []);
    expect(row.score).toBeNull();
    expect(row.scoreDelta).toBeNull();
  });

  it('keeps the change null on a first scan, with no previous score and no change stored', () => {
    const [row] = latestSignals([record({ previous_signal_score: null, signal_score_delta: null })], []);
    expect(row.score).toBe(60);
    expect(row.scoreDelta).toBeNull();
  });

  it('works the change out from the previous score when only the change is missing', () => {
    const [row] = latestSignals([record({ signal_score_delta: null })], []);
    expect(row.scoreDelta).toBe(6);
  });

  it('keeps a real no-change as known', () => {
    const [row] = latestSignals([record({ previous_signal_score: 60, signal_score_delta: 0 })], []);
    expect(row.scoreDelta).toBe(0);
  });

  it('keeps a missing part null, never a 0 bar', () => {
    const { volume_score: _gone, ...four } = PARTS;
    const [row] = latestSignals([record({}, four)], []);
    expect(row.scoreBreakdown.volumeScore).toBeNull();
    expect(row.scoreBreakdown.rsiScore).toBe(20);
  });

  it('keeps a missing 200-day figure unmeasured, never a 0 that reads as above its average', () => {
    // A name too new for a 200-day average: the worker stores no figure for it.
    const [bare] = latestSignals([record()], []);
    expect(Number.isNaN(bare.priceVsSma200)).toBe(true);
    const [below] = latestSignals([record({}, { ...PARTS, price_vs_sma_200: -3.2 })], []);
    expect(below.priceVsSma200).toBe(-3.2);
    // Level with the average is a figure the worker stored, so it stays a 0.
    const [level] = latestSignals([record({}, { ...PARTS, price_vs_sma_200: 0 })], []);
    expect(level.priceVsSma200).toBe(0);
  });

  it('keeps a missing 60-bar low unmeasured, never a 0 that reads as sitting at its low', () => {
    // A name with under 60 bars: the worker scores it from 35 and stores no 60-bar low.
    const [bare] = latestSignals([record()], []);
    expect(Number.isNaN(bare.distanceFromLow)).toBe(true);
    const [above] = latestSignals([record({}, { ...PARTS, distance_from_60_period_low: 4.2 })], []);
    expect(above.distanceFromLow).toBe(4.2);
    // At the low is a figure the worker stored, so it stays a 0.
    const [atLow] = latestSignals([record({}, { ...PARTS, distance_from_60_period_low: 0 })], []);
    expect(atLow.distanceFromLow).toBe(0);
  });

  it('keeps every figure of a whole row', () => {
    const [row] = latestSignals([record()], []);
    expect(row).toMatchObject({ score: 60, scoreDelta: 6, scoreBreakdown: { rsiScore: 20, macdScore: 25, priceLocationScore: 10, trendScore: 3, volumeScore: 2 } });
  });

  it('sorts a row with no score after every scored row', () => {
    const rows = latestSignals([record({ symbol: 'AAA', signal_score: null }), record({ symbol: 'BBB', signal_score: 12 })], []);
    expect(rows.map((row) => row.symbol)).toEqual(['BBB', 'AAA']);
  });
});
