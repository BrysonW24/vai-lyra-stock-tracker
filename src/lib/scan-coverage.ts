import { demoDashboardData } from '@/lib/demo-data';
import { noScoreSentence, type NoScore } from '@/lib/no-score';
import type { ScannerRun, ScannerRunStatus } from '@/types/scanner';

/** The worker's v1 public-universe counts are one indivisible completed-run record. */
export function readScanCoverage(
  status: ScannerRunStatus,
  payload: Record<string, unknown> | null | undefined,
): NonNullable<ScannerRun['coverage']> | null {
  if (status !== 'success') return null;
  const raw = payload?.scan_coverage;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (record.version !== 1 || record.universe !== 'active_scan_tickers') return null;
  const [listed, scored, priceOnly] = [record.listed_count, record.scored_count, record.price_only_count];
  if (![listed, scored, priceOnly].every((count) => Number.isSafeInteger(count) && (count as number) >= 0)) return null;
  if ((scored as number) + (priceOnly as number) > (listed as number)) return null;
  return { listed: listed as number, scored: scored as number, priceOnly: priceOnly as number };
}

/**
 * The one line under the Scan list count for an account: "All 99 scored on the last scan", or "97 of 99
 * scored on the last scan" when some were missed. Nothing when the counts are unavailable.
 */
export function scanCoverageLine(coverage: ScannerRun['coverage'] | null | undefined): string | null {
  if (!coverage || coverage.listed === 0) return null;
  return coverage.scored === coverage.listed
    ? `All ${coverage.listed} scored on the last scan`
    : `${coverage.scored} of ${coverage.listed} scored on the last scan`;
}

export function scanCoverageText(coverage: ScannerRun['coverage'] | null | undefined): string {
  if (!coverage) return 'Coverage counts are unavailable for the last completed scan.';
  return coverage.priceOnly > 0
    ? `Scored on the last completed scan: ${coverage.scored} of ${coverage.listed} listed names. Prices only: ${coverage.priceOnly}.`
    : `Scored on the last completed scan: ${coverage.scored} of ${coverage.listed} listed names.`;
}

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

/** "9 of the 62 names Lyra lists": the same count under a heading that already says these are scored. */
export function ofListed(scored: number, listed: number = listedCount()): string {
  return `${scored} of the ${listed} names Lyra lists`;
}

/** "62 of 62 listed names read." - for a page that counts the names it read a price for, not scores. */
export function pricesOfListed(read: number, listed: number): string {
  return `${read} of ${listed} listed names read.`;
}

/** What a button to a ticker page may promise: a score to open, none, or unknown because the scan was not read. */
export type TickerPageState = 'scanned' | 'not-scanned' | 'unread';

/**
 * The ticker page's own test for a name it can score: the scan carries the ticker and has not retired it. Any
 * other name lands on a page with no score, so a screen draws "Open X" only for 'scanned'. The names retired by
 * hand are asked of isRetired() by the page, which is server code and so is kept out of this file.
 */
export function tickerPageState(
  symbol: string,
  scan: { signals: readonly { symbol: string }[]; retiredSymbols?: readonly string[]; unavailable?: boolean },
): TickerPageState {
  if (scan.unavailable === true) return 'unread';
  const ticker = symbol.trim().toUpperCase();
  const carried = scan.signals.some((signal) => signal.symbol.toUpperCase() === ticker);
  return carried && !(scan.retiredSymbols?.includes(ticker) ?? false) ? 'scanned' : 'not-scanned';
}

/** What a screen says in the button's place, and only what is known: a name outside the scan may still have a price page. */
export function noTickerPageWords(symbol: string, state: Exclude<TickerPageState, 'scanned'>, noScore?: NoScore): string {
  if (state === 'unread') return `Data unavailable: Lyra could not read its scan, so it cannot say whether it scans ${symbol}.`;
  return noScore ? noScoreSentence(symbol, noScore) : `Lyra does not scan ${symbol} yet, so it has no score to open.`;
}
