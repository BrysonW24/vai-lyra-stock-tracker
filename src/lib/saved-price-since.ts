/**
 * Price change since a name was saved, read across share splits. The price a reader saved is in the
 * shares of that day; today's close is restated for any split since. Set side by side unchanged, a
 * 10-for-1 split reads as a 90% fall. The split factors come from the existing split history
 * (`Split` in holding-splits.ts); nothing here estimates a split.
 */
import type { Split } from '@/lib/holding-splits';

/** New shares for each old one across the splits after the save day, up to today (YYYY-MM-DD). */
export function splitFactorSince(splits: ReadonlyArray<Split>, savedAt: string, today: string): number {
  const saved = savedAt.slice(0, 10);
  return splits.filter((split) => split.date > saved && split.date <= today).reduce((product, split) => product * split.factor, 1);
}

/**
 * Percent change from the saved price to today's close, with the saved price put into today's
 * shares. Null when there is nothing to compare, or the split history has not been read (a price
 * change that may be a split is held back, not shown).
 */
export function priceSinceSaved(
  close: number,
  savedPrice: number | undefined,
  savedAt: string,
  splits: ReadonlyArray<Split> | null,
  today: string = new Date().toISOString().slice(0, 10),
): number | null {
  if (!savedPrice || !(close > 0) || splits === null) return null;
  const factor = splitFactorSince(splits, savedAt, today);
  if (!(factor > 0)) return null;
  const savedInToday = savedPrice / factor;
  return ((close - savedInToday) / savedInToday) * 100;
}
