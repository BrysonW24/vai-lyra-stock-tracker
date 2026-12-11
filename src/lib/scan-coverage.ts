import { demoDashboardData } from '@/lib/demo-data';

/**
 * Two numbers people mistake for each other: how many names Lyra LISTS (it can read a price for each), and how
 * many of those it SCORES today. Both pages say which one they mean, from here (row 627).
 */
export function listedCount(): number {
  return demoDashboardData.tickers.filter((ticker) => ticker.isActive !== false).length;
}

/** "Lyra scores 9 of the 62 names it lists." - for a page that shows scores. */
export function scoredOfListed(scored: number, listed: number = listedCount()): string {
  return `Lyra scores ${scored} of the ${listed} names it lists.`;
}

/** "62 of 62 listed names read." - for a page that counts the names it read a price for, not scores. */
export function pricesOfListed(read: number, listed: number): string {
  return `${read} of ${listed} listed names read.`;
}
