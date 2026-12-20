import type { DailyPriceSeries } from '@/lib/live-signals';

/**
 * The price card's ranges, as mockups/ticker.html draws them under the chart (1M chosen when the page opens).
 * Each is counted in calendar days back from the newest close, the way the month of prices always was.
 */
export const PRICE_RANGES = [
  { value: '1W', label: '1W', days: 7, words: 'a week' },
  { value: '1M', label: '1M', days: 30, words: 'a month' },
  { value: '3M', label: '3M', days: 91, words: 'three months' },
  { value: '1Y', label: '1Y', days: 366, words: 'a year' },
] as const;

export type PriceRange = (typeof PRICE_RANGES)[number]['value'];

export const DEFAULT_PRICE_RANGE: PriceRange = '1M';

/** The days the live engine passes on: the longest range. */
export const PRICE_HISTORY_DAYS = PRICE_RANGES[PRICE_RANGES.length - 1].days;

/** The closes dated on or after `days` calendar days before the newest one, oldest first. */
export function pointsWithin(points: DailyPriceSeries['points'], days: number): DailyPriceSeries['points'] {
  const newest = points.at(-1);
  if (!newest) return [];
  const cutoff = new Date(Date.parse(newest.date) - days * 86_400_000).toISOString().slice(0, 10);
  return points.filter((point) => point.date >= cutoff);
}
