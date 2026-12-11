/**
 * Which scanner run the Home tiles describe (board row 580).
 *
 * The worker inserts a run row as `running` the moment a scan starts, with no finish time and no counts.
 * The newest row used to be the one the tiles read, so for the minutes a scan takes Home said
 * "Scanned 1 minute ago" beside 0 names and "Overlay 0/0": a start time dressed as a finish and counts
 * that do not exist yet. Now the tiles read the newest FINISHED run, and a scan under way is a flag.
 *
 * A `running` row older than `RUNNING_MAX_HOURS` is a scan that died without writing its end, not a
 * scan under way: it is ignored, so the tiles never claim a scan is running for ever.
 */
export const RUNNING_MAX_HOURS = 2;

export interface RunLike {
  status: string;
  started_at: string;
}

export interface PickedRun<T extends RunLike> {
  /** The newest run that is neither `running` nor `skipped`, or the newest of all when none qualifies. */
  record: T | null;
  /** A scan started within `RUNNING_MAX_HOURS` has not finished. */
  scanning: boolean;
}

/** `records` newest first, as the query returns them. */
export function pickLatestRun<T extends RunLike>(records: readonly T[], now: number = Date.now()): PickedRun<T> {
  const scanning = records.some((r) => {
    if (r.status !== 'running') return false;
    const started = Date.parse(r.started_at);
    return Number.isFinite(started) && now - started <= RUNNING_MAX_HOURS * 3_600_000;
  });
  // Passes over a running row (not finished) and a skipped one (a market-hours-guard night that scanned nothing).
  const finished = records.find((r) => r.status !== 'running' && r.status !== 'skipped');
  return { record: finished ?? records[0] ?? null, scanning };
}
