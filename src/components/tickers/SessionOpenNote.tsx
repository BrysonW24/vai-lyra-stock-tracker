import { formatSessionDay } from '@/lib/format';

/**
 * While an exchange's session is open the score, status, volume and every other engine reading come from the
 * last FULL session (the same rule the hourly scanner follows - it never scores a bar still forming); only the
 * price and the day's change are live. Says so, with the exchange's own session day. Wraps: never cut at 320.
 */
export function SessionOpenNote({ scoredThrough }: { scoredThrough?: string | null }) {
  const day = formatSessionDay(scoredThrough);
  if (!day) return null;
  return (
    <p data-testid="session-open-note" className="mt-2 break-words text-[12px] leading-snug text-ink-dim">
      Session open: score and volume judged on the last full day ({day})
    </p>
  );
}
