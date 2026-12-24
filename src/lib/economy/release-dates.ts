import { economySeriesById } from './series';

/**
 * Dates of the next official figures, only where an official schedule is published and read.
 * The RBA's Monetary Policy Board schedule for 2027 (rba.gov.au/schedules-events/board-meeting-schedules.html,
 * read 18 Dec 2026): a meeting runs two days and the decision is announced on the second. The ABS publishes
 * its release calendar as a web page with no data feed, so its dates are the hand-kept list below: a tile with
 * no real date shows none (never an estimate).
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

/**
 * ABS release dates, typed by hand from the ABS "future releases" calendar (abs.gov.au/release-calendar/future-releases,
 * the monthly pages for December 2026 to May 2027), read on 18 Dec 2026. The ABS publishes the calendar only as web
 * pages with no feed, so this list is hand-kept and reviewed each quarter (LOOPS.md, loop 6). The ABS says dates
 * may change. Nothing shows before the day it was read or after the last month read.
 */
export const ABS_CALENDAR_URL = 'https://www.abs.gov.au/release-calendar/future-releases';
export const ABS_HELD_FROM = '2026-12-18';
export const ABS_HELD_TO = '2027-05-31';

/**
 * The ABS switched its website and data service off over the holidays, for everyone, "as part of precautionary
 * measures". Its own notice, read 25 Dec 2026 (the file is dated 23 Dec, 3:54pm Sydney), expects it back at 9am on
 * 4 January 2027. Nothing says it after that day begins, whatever the ABS does.
 */
export const ABS_SWITCHED_OFF = { from: '2026-12-23T04:54:00Z', until: '2027-01-03T22:00:00Z', backOn: '2027-01-04' } as const;

/** Is the ABS inside the shutdown it announced? */
export function absSwitchedOff(now: Date): boolean {
  return now.getTime() >= Date.parse(ABS_SWITCHED_OFF.from) && now.getTime() < Date.parse(ABS_SWITCHED_OFF.until);
}

/** The day the ABS expects to be back (ISO), for a page whose day is before it; null from that day on. */
export function absBackOn(today: string | undefined): string | null {
  return today && today >= ABS_SWITCHED_OFF.from.slice(0, 10) && today < ABS_SWITCHED_OFF.backOn ? ABS_SWITCHED_OFF.backOn : null;
}

export type AbsRelease = 'cpi' | 'labourForce' | 'wpi' | 'nationalAccounts';

export const ABS_RELEASE_DAYS: Record<AbsRelease, readonly string[]> = {
  /** Consumer Price Index, Australia (monthly). */
  cpi: ['2027-01-06', '2027-01-27', '2027-02-24', '2027-03-24', '2027-04-28', '2027-05-26'],
  /** Labour Force, Australia. */
  labourForce: ['2027-01-21', '2027-02-18', '2027-03-25', '2027-04-22', '2027-05-20'],
  /** Wage Price Index, Australia (quarterly). */
  wpi: ['2027-02-23', '2027-05-19'],
  /** Australian National Accounts: National Income, Expenditure and Product (quarterly). */
  nationalAccounts: ['2027-03-03'],
};

/** Which ABS release a tile's figure comes from, read off the series' own release page. */
function absReleaseFor(indicatorId: string): AbsRelease | null {
  const url = economySeriesById(indicatorId)?.sourceUrl ?? '';
  if (url.includes('/national-accounts/')) return 'nationalAccounts';
  if (url.includes('consumer-price-index')) return 'cpi';
  if (url.includes('labour-force-australia')) return 'labourForce';
  if (url.includes('wage-price-index')) return 'wpi';
  return null;
}

export function nextAbsRelease(release: AbsRelease, today: string): string | null {
  if (today < ABS_HELD_FROM || today > ABS_HELD_TO) return null;
  return ABS_RELEASE_DAYS[release].find((day) => day >= today) ?? null;
}

/** The day and the minute of the day on Sydney's clock, where both agencies announce. */
function sydneyClock(at: Date): { day: string; minutes: number } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Australia/Sydney', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(at).map(({ type, value }) => [type, value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/**
 * The first announcement held for a figure that was due after it was read and by now (ISO day), or null.
 * The ABS publishes at 11:30am Sydney and the RBA announces its rate at 2:30pm.
 */
export function newerDueSince(indicatorId: string, readAt: Date, now: Date): string | null {
  // What pay buys moves when the quarterly wages figure does.
  const release = absReleaseFor(indicatorId === 'realWages' ? 'wages' : indicatorId);
  const days: readonly string[] = indicatorId === 'cashRate' ? RBA_DECISION_DAYS : release ? ABS_RELEASE_DAYS[release] : [];
  const minute = indicatorId === 'cashRate' ? 14 * 60 + 30 : 11 * 60 + 30;
  const passed = (at: { day: string; minutes: number }, day: string) => at.day > day || (at.day === day && at.minutes >= minute);
  const read = sydneyClock(readAt);
  const today = sydneyClock(now);
  return days.find((day) => !passed(read, day) && passed(today, day)) ?? null;
}

/** The moment the ABS next publishes a figure (11:30am Sydney on its day), or null when no date is held. */
export function nextAbsReleaseAt(indicatorId: string, now: Date): Date | null {
  const release = absReleaseFor(indicatorId);
  for (const day of release ? ABS_RELEASE_DAYS[release] : []) {
    // 11:30am is 00:30 UTC in Sydney's summer time and 01:30 in winter: the one that reads 11:30 there.
    const at = [`${day}T00:30:00Z`, `${day}T01:30:00Z`].map((iso) => new Date(iso)).find((d) => sydneyClock(d).minutes === 11 * 60 + 30);
    if (at && at > now) return at;
  }
  return null;
}

export interface NextFigures {
  agency: 'RBA' | 'ABS';
  /** "9 Feb 2027" */
  date: string;
  url: string;
}

/** The next release for a tile, or null when no official schedule is held for it. */
export function nextFigures(indicatorId: string, today: string | undefined): NextFigures | null {
  if (!today) return null;
  if (indicatorId === 'cashRate') {
    const next = nextRbaDecision(today);
    return next ? { agency: 'RBA', date: dateWords(next), url: RBA_SCHEDULE_URL } : null;
  }
  const release = absReleaseFor(indicatorId);
  const next = release ? nextAbsRelease(release, today) : null;
  return next ? { agency: 'ABS', date: dateWords(next), url: ABS_CALENDAR_URL } : null;
}
