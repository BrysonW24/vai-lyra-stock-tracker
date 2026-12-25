/** Updates a week for What's New's chart (learn-whats-new-v3.html), counted from each release's own date. */
export interface PaceWeek {
  /** The Monday the week starts on, as "2026-12-21". */
  monday: string;
  updates: number;
}

const PLAIN_DAY = /^\d{4}-\d{2}-\d{2}$/;
const WEEK_MS = 7 * 86_400_000;

/** The Monday of the week a plain date falls in. The dates carry no time, so the sum is done in UTC throughout. */
function mondayOf(date: string): number {
  const at = new Date(`${date}T00:00:00Z`);
  return at.getTime() - ((at.getUTCDay() + 6) % 7) * 86_400_000;
}

/** Every week from the first release to the newest, oldest first. A week with none is nought, not left out; a date that is not a plain day is. */
export function updatesByWeek(releases: ReadonlyArray<{ date: string }>): PaceWeek[] {
  const counts = new Map<number, number>();
  for (const { date } of releases) {
    if (!PLAIN_DAY.test(date)) continue;
    const monday = mondayOf(date);
    counts.set(monday, (counts.get(monday) ?? 0) + 1);
  }
  if (counts.size === 0) return [];
  const first = Math.min(...counts.keys());
  const last = Math.max(...counts.keys());
  const weeks: PaceWeek[] = [];
  for (let monday = first; monday <= last; monday += WEEK_MS) {
    weeks.push({ monday: new Date(monday).toISOString().slice(0, 10), updates: counts.get(monday) ?? 0 });
  }
  return weeks;
}
