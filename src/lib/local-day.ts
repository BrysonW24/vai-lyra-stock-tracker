import { dateWords } from '@/lib/date-words';
import { validTimezone } from '@/lib/timezone';

/** Where "today" is read when a reader has saved no zone: the zone Lyra's schedules and calendar use. */
export const DEFAULT_DAY_ZONE = 'Australia/Sydney';

/** A calendar day (YYYY-MM-DD) in words - "Thu 10 Dec". It is a date, not an instant, so no zone shifts it. */
export function dayInWords(iso: string): string {
  return dayLabel(iso);
}

/** The calendar day (YYYY-MM-DD) in a zone; an instant can have different days in Sydney and GMT. */
export function localDayIso(now: Date, zone?: string | null): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: validTimezone(zone) ?? DEFAULT_DAY_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/**
 * A calendar day (YYYY-MM-DD) the way a reader says it: "Wed 9 Dec". The day is already a calendar day (it has no
 * time of day), so it is read at noon UTC and printed in UTC: no zone can move it to the day before or after.
 */
export function dayLabel(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  const at = dateWords(new Date(`${day}T12:00:00Z`), 'UTC');
  return at ? `${at.weekday} ${at.day} ${at.month}` : day;
}

/**
 * Whether a session's day is recent enough to go by its weekday alone. Counted in calendar days to today in Sydney,
 * which is never behind the reader's own day: on a Friday, last Friday is seven days back and needs its date.
 */
export function withinTheWeek(day: string, now: Date = new Date()): boolean {
  return (Date.parse(localDayIso(now)) - Date.parse(day)) / 86_400_000 < 7;
}

/** A session's day in words: "Friday" ("Fri" where there is little room) within the last week, "Fri 11 Dec" once older, so an old Friday never reads as the last one. */
export function sessionDayWords(day: string, now: Date = new Date(), weekday: 'long' | 'short' = 'long'): string {
  if (!withinTheWeek(day, now)) return dayLabel(day);
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-AU', { weekday, timeZone: 'UTC' });
}

const WRITTEN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "31 Jul 2026" for a plain YYYY-MM-DD day, never 2026-07-31. Anything else is returned as written. */
export function writtenDay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const month = m ? WRITTEN_MONTHS[Number(m[2]) - 1] : undefined;
  return m && month ? `${Number(m[3])} ${month} ${m[1]}` : iso;
}

/**
 * The earliest day a buy can be dated. It refuses a slip and not an old holding: a year typed as "24" is the year 24 in a
 * date box, and saved it would move the day of a holding that already had a good one.
 */
export const EARLIEST_BUY_DAY = '1900-01-01';
export const TOO_EARLY = 'Check the year, which must be 1900 or later.';
