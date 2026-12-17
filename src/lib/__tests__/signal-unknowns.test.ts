/**
 * A score, a previous score or a score part the engine did not store stays unknown on the row - never
 * a 0 score, never "no change since the last scan", never a 0 bar - while the numbers keep their old
 * placeholder values for every other reader of SignalRow.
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
  it('flags a missing score instead of reading it as 0', () => {
    const [row] = latestSignals([record({ signal_score: null })], []);
    expect(row.scoreUnknown).toBe(true);
    expect(row.score).toBe(0);
  });

  it('flags a first scan, with no previous score and no change stored', () => {
    const [row] = latestSignals([record({ previous_signal_score: null, signal_score_delta: null })], []);
    expect(row.previousScoreUnknown).toBe(true);
    expect(row.scoreDelta).toBe(0);
  });

  it('works the change out from the previous score when only the change is missing', () => {
    const [row] = latestSignals([record({ signal_score_delta: null })], []);
    expect(row.previousScoreUnknown).toBeUndefined();
    expect(row.scoreDelta).toBe(6);
  });

  it('keeps a real no-change as known', () => {
    const [row] = latestSignals([record({ previous_signal_score: 60, signal_score_delta: 0 })], []);
    expect(row.previousScoreUnknown).toBeUndefined();
    expect(row.scoreDelta).toBe(0);
  });

  it('flags a breakdown with a part missing', () => {
    const { volume_score: _gone, ...four } = PARTS;
    const [row] = latestSignals([record({}, four)], []);
    expect(row.breakdownUnknown).toBe(true);
    expect(row.scoreBreakdown.volumeScore).toBe(0);
  });

  it('sets no flag on a whole row', () => {
    const [row] = latestSignals([record()], []);
    expect(row).not.toHaveProperty('scoreUnknown');
    expect(row).not.toHaveProperty('previousScoreUnknown');
    expect(row).not.toHaveProperty('breakdownUnknown');
  });
});
