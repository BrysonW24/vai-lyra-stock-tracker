import { SESSION_OPEN_NOTE_CLASS, sessionOpenNoteText } from '@/components/tickers/session-open-note-text';

/**
 * While an exchange's session is open the score, status, volume and every other engine reading come from the
 * last FULL session (the same rule the hourly scanner follows - it never scores a bar still forming); only the
 * price and the day's change are live. Says so, with the exchange's own session day. Wraps: never cut at 320.
 */
export function SessionOpenNote({ open, scoredThrough }: { open: boolean; scoredThrough?: string | null }) {
  if (!open) return null;
  const text = sessionOpenNoteText(scoredThrough);
  return (
    <p data-testid="session-open-note" className={SESSION_OPEN_NOTE_CLASS}>
      {text}
    </p>
  );
}
