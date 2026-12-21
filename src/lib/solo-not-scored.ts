import type { SignalRow } from '@/types/scanner';

/** What Solo says about a name outside Lyra's scan (row 332): the long form on lists, the short form where it is added. */
export const SOLO_NOT_SCORED_NOTE =
  "Names outside Lyra's scan are priced but not scored on Solo. With an account, Lyra scores names you add within about 30 minutes (the scan runs twice an hour), when it can read their price history.";
export const SOLO_NOT_SCORED_SHORT = 'Not scored on Solo.';

/**
 * The names a page's scan carries a real score for: read live, never a sample. The same test a Solo
 * row applies to itself (`scanned`), so the add line and the row it adds cannot disagree.
 */
export function scoredNames(signals: ReadonlyArray<Pick<SignalRow, 'symbol' | 'close' | 'sample'>>): string[] {
  return signals.filter((signal) => signal.close > 0 && !signal.sample).map((signal) => signal.symbol.toUpperCase());
}

/**
 * One answer to "is this name outside Lyra's scan?", from the names the page's scan scores. It used to
 * ask the type-ahead's starter list, which is not the scan set: Solo said "Not scored" of a name it
 * then showed at 85 (Lyra-walk, 21 Dec).
 */
export function outsideScan(symbol: string, scored: readonly string[]): boolean {
  const upper = symbol.toUpperCase().trim();
  return !scored.some((name) => name.toUpperCase() === upper);
}
