/**
 * The latest calendar day (YYYY-MM-DD) anywhere on earth right now: the date in UTC+14. It is the upper
 * bound for "not in the future" when a reader's own zone is not known, so nobody is refused for typing
 * their own today. It is NOT a reader's today: when the zone is known use localDayIso (src/lib/local-day.ts).
 */
export function latestDayAnywhere(now: Date = new Date()): string {
  return new Date(now.getTime() + 14 * 3_600_000).toISOString().slice(0, 10);
}
