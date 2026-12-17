import { CATALYSTS, CATALYSTS_CURATED_AS_OF, scoreCatalyst, type Catalyst, type ScoredCatalyst } from '@/lib/catalysts';
import { dayLabel, localDayIso } from '@/lib/local-day';

/** How far ahead "this week" reads: today and the next six days. */
export const EVENT_WINDOW_DAYS = 7;
/** A hand-kept list older than this says so, so an empty week is not read as "nothing is coming". */
export const EVENTS_STALE_AFTER_DAYS = 30;

const DAY_MS = 86_400_000;

/** Whole calendar days between two YYYY-MM-DD days. Both are dates, so no zone or clock shifts the answer. */
export function daysBetween(fromDay: string, toDay: string): number {
  return Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / DAY_MS);
}

export interface HomeEvent {
  catalyst: ScoredCatalyst;
  /** Days from today (0 = today), counted in the reader's day, not the server's. */
  days: number;
  /** "Today", "Tomorrow" or "Wed 23 Dec". */
  when: string;
}

export interface HomeEvents {
  /** Every event in the window, soonest first (a tie goes to the hotter one). */
  items: HomeEvent[];
  curatedDaysAgo: number;
  curatedOn: string;
  /** The hand-kept list is old enough that an empty week proves nothing. */
  listIsOld: boolean;
}

/**
 * The dated events inside the next seven days, from the hand-kept list. Days are counted from the reader's
 * calendar day in a fixed zone (Sydney unless they saved one), never the server's clock, so the same event
 * reads the same on the server and in the browser.
 */
export function homeEvents(now: Date, zone?: string | null, catalysts: Catalyst[] = CATALYSTS, curatedOn: string = CATALYSTS_CURATED_AS_OF): HomeEvents {
  const today = localDayIso(now, zone);
  const items = catalysts
    .map((catalyst) => ({ catalyst: scoreCatalyst(catalyst, now), days: daysBetween(today, catalyst.date) }))
    .filter(({ days }) => days >= 0 && days < EVENT_WINDOW_DAYS)
    .sort((a, b) => a.days - b.days || b.catalyst.heat - a.catalyst.heat)
    .map(({ catalyst, days }) => ({ catalyst, days, when: days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : dayLabel(catalyst.date) }));
  const curatedDaysAgo = Math.max(0, daysBetween(curatedOn, today));
  return { items, curatedDaysAgo, curatedOn, listIsOld: curatedDaysAgo > EVENTS_STALE_AFTER_DAYS };
}
