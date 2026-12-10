import { formatSessionDay } from '@/lib/format';

/** Shared by the note and by the Playwright fit check, so the measured element is the shipped one. */
export const SESSION_OPEN_NOTE_CLASS = 'mt-2 break-words text-[12px] leading-snug text-ink-dim';

/** The line while a session is open. With no readable day it still says the score is a finished day's, never nothing. */
export function sessionOpenNoteText(day: string | null | undefined): string {
  const named = formatSessionDay(day);
  return named
    ? `Session open: score and volume judged on the last full day (${named})`
    : 'Score judged on the last full day; the day could not be read';
}

/** The short mark that sits beside a score while the session is open and the price beside it is live. */
export function asOfMarkText(day: string | null | undefined): string {
  const named = formatSessionDay(day);
  return named ? `as of ${named}` : 'as of the last full day';
}
