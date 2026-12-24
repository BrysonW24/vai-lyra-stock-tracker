/**
 * Scan-freshness read for the shell "Live / Stale" market-status badge.
 *
 * Hourly cadence; treat anything older than ~2x cadence as stale so a dead cron stops wearing a
 * confident green "Live" badge. Returns hours-since-scan so the label can say exactly how old the
 * data is. Pure and clock-injectable (pass `now` in tests) - it is UTC epoch math, so it is
 * timezone-agnostic by construction. Extracted from AppShell for behavioral coverage (2026-07-27
 * audit V3: shell freshness was untested).
 */
export const STALE_AFTER_HOURS = 2;

export function scanFreshness(finishedAt: string, now: number = Date.now()): { stale: boolean; hoursAgo: number } {
  const finished = new Date(finishedAt).getTime();
  if (!Number.isFinite(finished) || finished > now) return { stale: true, hoursAgo: 0 };
  const hoursAgo = (now - finished) / 3_600_000;
  return { stale: hoursAgo > STALE_AFTER_HOURS, hoursAgo };
}

/** What to tell a reader about the scan behind the page, or null when it is fresh. */
export type ScanAge =
  /** No scan has finished yet. */
  | { kind: 'none' }
  /** The newest scan stopped early; `at` is when, or null when no time was stored. */
  | { kind: 'failed'; at: string | null }
  /** Every recent run was skipped, so nothing was scanned lately. */
  | { kind: 'skipped' }
  /** The newest scan finished, but too long ago; `age` is whole hours, or whole days from a day up. */
  | { kind: 'old'; at: string; age: string };

/**
 * The header's Live / Stale mark in words, for widths where the mark is not drawn. Hours and days are
 * rounded down, so "3 hours ago" never overstates how fresh the scan is.
 */
export function scanAge(run: { status: string; finishedAt: string }, now: number = Date.now()): ScanAge | null {
  const finished = Date.parse(run.finishedAt);
  const timed = Number.isFinite(finished);
  if (run.status === 'failed') return { kind: 'failed', at: timed ? run.finishedAt : null };
  // No run on record at all carries no time (data.ts NO_RUN).
  if (!timed) return { kind: 'none' };
  // A skipped run is only the latest when no scan finished among the recent runs (latest-run.ts).
  if (run.status === 'skipped') return { kind: 'skipped' };
  const { stale, hoursAgo } = scanFreshness(run.finishedAt, now);
  if (!stale) return null;
  // A finish time ahead of the clock is not a time to print: the scan's age is not known.
  if (finished > now) return { kind: 'none' };
  const days = Math.floor(hoursAgo / 24);
  const hours = Math.floor(hoursAgo);
  return { kind: 'old', at: run.finishedAt, age: days >= 1 ? `${days} ${days === 1 ? 'day' : 'days'}` : `${hours} hours` };
}
