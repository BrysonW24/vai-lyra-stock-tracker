/**
 * The worker's own rules for the trend state, the MACD state and the plain read, for the live daily engine
 * (src/lib/live-signals.ts). Ports of workers/stock_scanner/derived_features.py (trend_state, macd_state) and
 * workers/stock_scanner/plain_read.py, held to them by contracts/trend-read-vectors.json: the same bars give
 * the same state and the same sentences in both engines (src/lib/__tests__/trend-read-parity.test.ts and
 * tests/test_trend_read_parity.py).
 *
 * Engine code, not page code: the ticker page only shows what these return.
 */
import type { SignalStatus, TrendState } from '@/types/scanner';

const TREND_STATES: readonly TrendState[] = ['short_term_recovery', 'above_long_trend', 'near_long_trend', 'below_long_trend', 'broken_trend'];

export function isTrendState(value: unknown): value is TrendState {
  return typeof value === 'string' && (TREND_STATES as readonly string[]).includes(value);
}

/** derived_features.trend_state. The first match wins; ties go up. Under 200 bars there is no 200 average, so "broken_trend". */
export function trendStateOf(close: number | null, sma20: number | null, sma50: number | null, sma200: number | null): TrendState {
  if (close == null || sma200 == null) return 'broken_trend';
  if (sma20 != null && sma50 != null && sma20 >= sma50 * 0.95 && close >= sma20) return 'short_term_recovery';
  if (close >= sma200) return 'above_long_trend';
  if (close >= sma200 * 0.95) return 'near_long_trend';
  if (close < sma200 * 0.9) return 'broken_trend';
  return 'below_long_trend';
}

export type MacdState = 'bullish_cross' | 'bearish_cross' | 'bearish_but_improving' | 'weakening' | 'neutral';

/** derived_features.macd_state: a cross against the bar before first, then the histogram's direction. */
export function macdStateOf(
  macd: number | null,
  macdSignal: number | null,
  previousMacd: number | null,
  previousMacdSignal: number | null,
  histogram: number | null,
  histogramDelta1: number | null,
): MacdState {
  if (macd != null && macdSignal != null && previousMacd != null && previousMacdSignal != null) {
    if (previousMacd <= previousMacdSignal && macd > macdSignal) return 'bullish_cross';
    if (previousMacd >= previousMacdSignal && macd < macdSignal) return 'bearish_cross';
  }
  if (histogram != null && histogram < 0 && histogramDelta1 != null && histogramDelta1 > 0) return 'bearish_but_improving';
  if (histogramDelta1 != null && histogramDelta1 < 0) return 'weakening';
  return 'neutral';
}

/** plain_read.BAND_SENTENCE: the score's band as the read's headline. */
const BAND_SENTENCE: Partial<Record<SignalStatus, string>> = {
  strong_setup: 'Beaten down and turning up.',
  watchlist_setup: 'Beaten down and starting to turn.',
  no_signal: 'No setup here right now.',
  weakening: 'The setup is weakening.',
  invalidated: 'The earlier setup no longer holds.',
};

/** plain_read.MOMENTUM_SENTENCE: the MACD state as one sentence. Neutral says nothing. */
const MOMENTUM_SENTENCE: Partial<Record<MacdState, string>> = {
  bearish_but_improving: 'Momentum is improving but has not confirmed.',
  bullish_cross: 'Momentum has just turned up.',
  bearish_cross: 'Momentum has just turned down.',
  weakening: 'Momentum is fading.',
};

/** plain_read.plain_read: the band, momentum, then where the price sits against its 60-bar low. A missing fact is left out. */
export function plainReadOf(input: {
  status: SignalStatus;
  macdState: MacdState | null;
  distanceFromLow: number | null;
  /** True on daily bars ("60-day"); a scan in any other bars says "60-bar". */
  daily: boolean;
}): string[] {
  const lines: string[] = [];
  const band = BAND_SENTENCE[input.status];
  if (band) lines.push(band);
  const momentum = input.macdState ? MOMENTUM_SENTENCE[input.macdState] : undefined;
  if (momentum) lines.push(momentum);
  const distance = input.distanceFromLow;
  if (distance != null && Number.isFinite(distance)) {
    const whole = Math.floor(Math.abs(distance) + 0.5);
    const span = input.daily ? '60-day' : '60-bar';
    if (whole === 0) lines.push(`It sits at its ${span} low.`);
    else if (distance > 0) lines.push(`It sits ${whole}% above its ${span} low.`);
    else lines.push(`It sits ${whole}% below its ${span} low.`);
  }
  return lines;
}
