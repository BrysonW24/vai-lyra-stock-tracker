import { dateWords } from '@/lib/date-words';

/** Every time in the story is in the reader's own zone, never UTC (row 529). */
export function formatInZone(iso: string, timeZone: string): string {
  const at = dateWords(new Date(iso), timeZone);
  return at ? `${at.weekday}, ${at.day} ${at.month}, ${at.clock}` : '';
}

/** A day as the reader's own calendar names it ("Wed 9 Dec"), for an instant inside that day. */
export function formatSessionDay(iso: string, timeZone: string): string {
  const at = dateWords(new Date(iso), timeZone);
  return at ? `${at.weekday} ${at.day} ${at.month}` : '';
}

/** A calendar date (YYYY-MM-DD) has no zone: it is the same day for everyone, so it is never shifted. */
export function formatCalendarDate(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  if (!y || !m || !d) return dateISO;
  const at = dateWords(new Date(Date.UTC(y, m - 1, d)), 'UTC');
  return at ? `${at.weekday}, ${at.day} ${at.month}` : dateISO;
}

/** Whole calendar days from the reader's today (in their zone) to a YYYY-MM-DD date. Negative = passed. */
export function daysUntilInZone(dateISO: string, now: Date, timeZone: string): number {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const toUtc = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(dateISO) - toUtc(today)) / 86_400_000);
}
