import { describe, it, expect } from 'vitest';
import { latestSignals, type SignalRecord } from '../data';
import { formatMeasuredOutcome } from '../outcomes';
import { formatSignedPercent } from '../format';

function record(payload: Record<string, unknown>): SignalRecord {
  return {
    symbol: 'NVDA',
    timeframe: '1h',
    candle_time: '2026-12-09T21:00:00Z',
    signal_score: 60,
    signal_type: 'momentum_recovery_v1',
    signal_status: 'watchlist_setup',
    previous_signal_score: 23,
    signal_score_delta: 37,
    action_state: 'watch',
    lifecycle_state: 'upgraded',
    explanation: null,
    raw_payload: payload,
  } as SignalRecord;
}

describe('source to screen: unmeasured 1H change', () => {
  it('keeps a missing price_change_1h unmeasured instead of a flat 0', () => {
    const [row] = latestSignals([record({ close: 132.82, price_change_1d: 2.28 })], []);
    expect(Number.isNaN(row.priceChange1h)).toBe(true);
    expect(formatSignedPercent(row.priceChange1h)).toBe('-');
    expect(row.priceChange1d).toBeCloseTo(2.28);
  });

  it('keeps a measured 1H change, including a real zero', () => {
    const [up] = latestSignals([record({ price_change_1h: 0.4 })], []);
    expect(up.priceChange1h).toBe(0.4);
    const [flat] = latestSignals([record({ price_change_1h: 0 })], []);
    expect(flat.priceChange1h).toBe(0);
  });
});

describe('source to screen: measured outcome sentence', () => {
  it('names the median and the average, so a median is not read as the typical return', () => {
    const s = formatMeasuredOutcome({ count: 7689, median: 0.619, mean: 0.337, winRatePct: 51 });
    expect(s).toContain('median 20-day return +0.6%');
    expect(s).toContain('average +0.3%');
    expect(s).not.toMatch(/returned/);
  });

  it('shows the sign difference when median and mean disagree', () => {
    const s = formatMeasuredOutcome({ count: 4999, median: 0.4, mean: -0.332, winRatePct: 51 });
    expect(s).toContain('median 20-day return +0.4%');
    expect(s).toContain('average -0.3%');
  });
});
