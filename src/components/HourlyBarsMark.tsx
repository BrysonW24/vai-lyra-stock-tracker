import { HOURLY_MARK, STORED_BARS_LINE } from '@/lib/bar-basis';

/** Shown on a row that is the last hourly scan, where a tooltip may never show (a phone). Row 589. */
export function HourlyBarsMark() {
  return (
    <span data-hourly-mark title={STORED_BARS_LINE} className="rounded border border-line-strong bg-panel px-1 text-xs font-normal leading-tight text-ink-3">
      {HOURLY_MARK}
    </span>
  );
}
