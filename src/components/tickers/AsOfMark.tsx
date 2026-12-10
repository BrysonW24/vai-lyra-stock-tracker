import { asOfMarkText } from '@/components/tickers/session-open-note-text';

/**
 * A short mark for a score (or a finished-day factor) that sits beside a LIVE price while the session is
 * open: the score is judged on the last full day, the price is not. One component for every screen, so the
 * wording is the same everywhere; the full sentence lives in the drawer and on the ticker page.
 * Absent when the session is closed. 11px, and it may wrap.
 */
export function AsOfMark({ open, scoredThrough, className = '' }: { open?: boolean; scoredThrough?: string | null; className?: string }) {
  if (!open) return null;
  return (
    <span data-testid="as-of-mark" className={`text-[11px] font-normal normal-case leading-tight tracking-normal text-ink-dim ${className}`.trim()}>
      {asOfMarkText(scoredThrough)}
    </span>
  );
}
