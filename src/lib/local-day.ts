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
