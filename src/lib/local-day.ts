import { validTimezone } from '@/lib/timezone';

/** Where "today" is read when a reader has saved no zone: the zone Lyra's schedules and calendar use. */
export const DEFAULT_DAY_ZONE = 'Australia/Sydney';

/**
 * The calendar day (YYYY-MM-DD) in a zone. `new Date().toISOString().slice(0, 10)` is the UTC day,
 * which for a Sydney reader is yesterday until 11:00 (10:00 in winter).
 */
/** A calendar day (YYYY-MM-DD) in words - "Thu 10 Dec". It is a date, not an instant, so no zone shifts it. */
export function dayInWords(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d))).replace(',', '');
}

export function localDayIso(now: Date, zone?: string | null): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: validTimezone(zone) ?? DEFAULT_DAY_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/**
 * A calendar day (YYYY-MM-DD) the way a reader says it: "Wed 9 Dec". The day is already a calendar day (it has no
 * time of day), so it is read at noon UTC and printed in UTC: no zone can move it to the day before or after.
 */
export function dayLabel(day: string): string {
  const at = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(at.getTime())) return day;
  const parts = new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('weekday')} ${get('day')} ${get('month')}`;
}
