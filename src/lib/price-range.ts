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

/**
 * How far the first close in a range may sit after the range's start before the range is called short: a week,
 * for weekends, holidays and a year's read that starts a day or two inside the year.
 */
const SPAN_SLACK_DAYS = 7;

export type RangeRead =
  /** Under two closes in the range, or closes without a currency: nothing honest to draw. */
  | { kind: 'too-few' }
  /** The closes to draw; `since` names the first close's day when the closes start later than the range does. */
  | { kind: 'line'; points: DailyPriceSeries['points']; since?: string };

const priced = (series: DailyPriceSeries) => /^[A-Z]{3}$/.test(series.currency ?? '');

/** Whether any range of this read can draw: two closes or more, with a currency. */
export function canDrawAnyRange(series: DailyPriceSeries): boolean {
  return series.points.length >= 2 && priced(series);
}

/** "14 Oct", or "14 Oct 2025" when the year is not the newest close's year. */
function dayWords(date: string, newest: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  const sameYear = date.slice(0, 4) === newest.slice(0, 4);
  return day.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC' });
}

/** What the price card can draw for one range of a read. */
export function rangeRead(series: DailyPriceSeries, days: number): RangeRead {
  if (!canDrawAnyRange(series)) return { kind: 'too-few' };
  const points = pointsWithin(series.points, days);
  const first = points[0];
  const newest = points.at(-1);
  if (!first || !newest || points.length < 2) return { kind: 'too-few' };
  const start = Date.parse(newest.date) - days * 86_400_000;
  const late = Date.parse(first.date) - start > SPAN_SLACK_DAYS * 86_400_000;
  return late ? { kind: 'line', points, since: dayWords(first.date, newest.date) } : { kind: 'line', points };
}

