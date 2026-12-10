import type { SignalRow } from '@/types/scanner';

/**
 * Which bars a row's averages count (board row 534). The worker scans hourly bars, so its stored
 * 20/50/200 averages are 20/50/200 HOURLY bars; the 200 is about 31 trading days. A row recomputed
 * on daily bars (`scoredOn: 'daily'`) counts days. A sample row is not a scan at all.
 */
export function isStoredRead(signal: Pick<SignalRow, 'scoredOn' | 'sample'>): boolean {
  return signal.sample !== true && signal.scoredOn !== 'daily';
}

/** The one line a stored hourly row carries beside its averages. */
export const STORED_BARS_LINE =
  'These averages are from the last hourly scan, so they count hourly bars, not days: the 200 covers about 31 trading days.';
