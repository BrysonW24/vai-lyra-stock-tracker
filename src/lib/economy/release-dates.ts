/**
 * Dates of the next official figures, only where an official schedule is published and read.
 * The RBA's Monetary Policy Board schedule for 2027 (rba.gov.au/schedules-events/board-meeting-schedules.html,
 * read 18 Dec 2026): a meeting runs two days and the decision is announced on the second. The ABS publishes
 * its release calendar as a web page with no data feed, so no ABS date is held here: a tile with no real
 * date shows none (never an estimate).
 */
export const RBA_SCHEDULE_URL = 'https://www.rba.gov.au/schedules-events/board-meeting-schedules.html';

/** The decision day of each 2027 board meeting, ISO dates. The 2028 schedule is not held until the RBA's 2027 page lists it. */
export const RBA_DECISION_DAYS = ['2027-02-09', '2027-03-23', '2027-05-04', '2027-06-22', '2027-08-10', '2027-09-28', '2027-11-02', '2027-12-14'] as const;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2027-02-09" as "9 Feb 2027". */
export function dateWords(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[(month ?? 1) - 1]} ${year}`;
}

/** The 2026 schedule is not held, so before this day the next decision is unknown, not February. */
const HELD_FROM = '2026-12-10';

/** The next RBA decision day on or after today (ISO), or null when the held schedule has run out or has not begun. */
export function nextRbaDecision(today: string): string | null {
  if (today < HELD_FROM) return null;
  return RBA_DECISION_DAYS.find((day) => day >= today) ?? null;
}

export interface NextFigures {
  agency: 'RBA';
  /** "9 Feb 2027" */
  date: string;
  url: string;
}

/** The next release for a tile, or null when no official schedule is held for it. Only the cash rate has one. */
export function nextFigures(indicatorId: string, today: string | undefined): NextFigures | null {
  if (indicatorId !== 'cashRate' || !today) return null;
  const next = nextRbaDecision(today);
  return next ? { agency: 'RBA', date: dateWords(next), url: RBA_SCHEDULE_URL } : null;
}
