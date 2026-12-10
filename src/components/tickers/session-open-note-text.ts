import { formatSessionDay } from '@/lib/format';

/** Shared by the note and by the Playwright fit check, so the measured element is the shipped one. */
export const SESSION_OPEN_NOTE_CLASS = 'mt-2 break-words text-[12px] leading-snug text-ink-dim';

export function sessionOpenNoteText(day: string | null | undefined): string {
  const named = formatSessionDay(day);
  return named ? `Session open: score and volume judged on the last full day (${named})` : '';
}
