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

/** A session's day in words: "Friday" within the last week, "Fri 11 Dec" once older, so an old Friday never reads as the last one. */
export function sessionDayWords(day: string, now: Date = new Date()): string {
  if (!withinTheWeek(day, now)) return dayLabel(day);
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-AU', { weekday: 'long', timeZone: 'UTC' });
}

const WRITTEN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "31 Jul 2026" for a plain YYYY-MM-DD day, never 2026-07-31. Anything else is returned as written. */
export function writtenDay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const month = m ? WRITTEN_MONTHS[Number(m[2]) - 1] : undefined;
  return m && month ? `${Number(m[3])} ${month} ${m[1]}` : iso;
}

const noYear = (day: string) => writtenDay(day).replace(/ \d{4}$/, '');
/** "Tue 16 Jun". Not `dayLabel`, which writes June, July and Sept: the two ends of one line would spell a month two ways. */
const withWeekday = (day: string) => `${dayLabel(day).split(' ')[0]} ${noYear(day)}`;

/**
 * The two ends of a chart's line, in the fewest words that cannot be read as another day. `from` and `to` are the
 * calendar days of its first and last figure. Within a week the first day keeps its weekday ("Wed 16 Dec"); past six
 * months, or in another year, it has its year ("9 Feb 2026"); between those it is "24 Nov". `short` is the first day
 * for a tile on a 320 phone: "16 Dec" up to six months, and "Feb 2026" past that, where the year matters more. Null
 * when either is not a day, or the line does not run forward. The last day never shows a year, as a line ends now: for
 * one that ended in an earlier year (a share that stopped trading), the caller has to say so.
 */
export function lineEnds(from: string, to: string): { from: string; short: string; to: string } | null {
  const [first, last] = [from, to].map((day) => (writtenDay(day) === day ? NaN : Date.parse(`${day}T12:00:00Z`))) as [number, number];
  if (!(last > first)) return null;
  const days = Math.round((last - first) / 86_400_000);
  if (days <= 7) return { from: withWeekday(from), short: noYear(from), to: noYear(to) };
  if (days > 183) return { from: writtenDay(from), short: writtenDay(from).replace(/^\d+ /, ''), to: noYear(to) };
  return { from: from.slice(0, 4) === to.slice(0, 4) ? noYear(from) : writtenDay(from), short: noYear(from), to: noYear(to) };
}

/** What a card says once of the small lines in it: "24 Nov to Wed 23 Dec", never "30 days", which has no end. */
export function lineSpanWords(from: string, to: string): string | null {
  const ends = lineEnds(from, to);
  return ends && `${ends.from} to ${withWeekday(to)}`;
}

/**
 * The earliest day a buy can be dated. It refuses a slip and not an old holding: a year typed as "24" is the year 24 in a
 * date box, and saved it would move the day of a holding that already had a good one.
 */
export const EARLIEST_BUY_DAY = '1900-01-01';
export const TOO_EARLY = 'Check the year, which must be 1900 or later.';
