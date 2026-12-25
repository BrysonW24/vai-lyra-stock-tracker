import { dateWords } from '@/lib/date-words';

/**
 * Dates on the models screen, always in Sydney. The server and the reader's browser can sit in
 * different zones; a date printed with no zone can name different days in the two, which React reports
 * as a hydration mismatch (error 418).
 */
const ZONE = 'Australia/Sydney';

/** "17 Dec 2026", or the text as stored when it is not a date. */
export function sydneyDay(iso: string): string {
  const at = dateWords(new Date(iso), ZONE);
  return at ? `${at.day} ${at.month} ${at.year}` : iso;
}

/** "17 Dec 2026, 7:00 am", or the text as stored when it is not a date. */
export function sydneyDayTime(iso: string): string {
  const at = dateWords(new Date(iso), ZONE);
  return at ? `${at.day} ${at.month} ${at.year}, ${at.clock}` : iso;
}
