import type { ReactNode } from 'react';
import { HOURLY_MARK, isStoredRead, STORED_BARS_LINE } from '@/lib/bar-basis';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import type { SignalRow } from '@/types/scanner';

/** Shown on a row that is the last hourly scan, where a tooltip may never show (a phone). Row 589. */
export function HourlyBarsMark() {
  return (
    <span data-hourly-mark title={STORED_BARS_LINE} className="rounded border border-line-strong bg-panel px-1 text-xs font-normal leading-tight text-ink-3">
      {HOURLY_MARK}
    </span>
  );
}

/** The mark for a row still on the scan's hourly score, in a list of daily ones; nothing for any other row. */
export function hourlyMark(signal: Pick<SignalRow, 'score' | 'scoredOn' | 'sample'> | null | undefined): ReactNode {
  return signal && Number.isFinite(signal.score) && isStoredRead(signal, !isSupabaseConfigured()) ? <HourlyBarsMark /> : undefined;
}
