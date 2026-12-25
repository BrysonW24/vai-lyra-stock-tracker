import type { SignalRow } from '@/types/scanner';

/**
 * Which bars a row's averages count (board row 534). The worker scans hourly bars, so its stored
 * 20/50/200 averages are 20/50/200 HOURLY bars; the 200 is about 31 trading days. A row recomputed
 * on daily bars (`scoredOn: 'daily'`) counts days. A sample row is not a scan at all, and Solo has none.
 */
export function isStoredRead(signal: Pick<SignalRow, 'scoredOn' | 'sample'>, solo = false): boolean {
  // Solo (no Supabase) never carries the worker's stored scan: its rows are read live or authored samples.
  return !solo && signal.sample !== true && signal.scoredOn !== 'daily';
}

/** The one line a stored hourly row carries beside its averages. */
export const STORED_BARS_LINE =
  'These averages are from the last hourly scan, so they count hourly bars, not days: the 200 covers about 31 trading days.';

/** The visible mark (a phone shows no tooltip): this row is the last hourly scan. */
export const HOURLY_MARK = 'hourly prices';

/**
 * Two scores for one name (26 December 2026). Screens score daily prices; the scan behind the alerts and the daily
 * messages scores hourly prices, and the market test on Track Record is of the hourly score. One sentence to a line.
 */
/** For a screen that shows a daily score: the full read, Track Record's list and an account's Portfolio table are hourly. */
export const SCREEN_SCORE_LINE = 'The score on screen is worked out from daily prices.';
/** For a page about every screen. */
export const MOST_SCREENS_LINE = 'Most screens work the score out from daily prices.';
export const MESSAGE_SCORE_LINE = 'Alerts and daily messages use hourly prices, so the two can differ.';
export const TESTED_SCORE_LINE = 'Track Record tests the hourly one.';
/** On a screen whose scores are the scan's own (the full read behind a Telegram message). */
export const HOURLY_SCREEN_LINES = ['Scores here use hourly prices.', 'Most other screens use daily prices, so they can differ.'];
