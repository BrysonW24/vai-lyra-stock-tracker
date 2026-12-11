import { relativeTime } from '@/lib/format';

/**
 * Says what the price IS as of (the latest daily close, or the latest price while that session is still open), with when it was fetched in small print -
 * "read 28 seconds ago" on yesterday's close read as a live quote. On the account build the tile is
 * the last scan time, as before.
 */
export function PriceAsOfTile({ daily, sample, lastUpdated, final = false }: { daily: boolean; sample: boolean; lastUpdated: string; final?: boolean }) {
  return (
    <div className="rounded-cell border border-line-strong bg-panel p-2">
      <p className="break-words text-[9px] uppercase tracking-[0.12em] text-ink-3">{daily ? 'Price as of' : 'Last scan'}</p>
      <p className="break-words text-sm font-semibold leading-tight md:text-base">
        {daily && sample ? 'Sample, not read' : daily ? (final ? 'Latest daily close' : 'Latest daily price') : relativeTime(lastUpdated)}
      </p>
      {daily && !sample && <p className="break-words text-[9px] leading-snug text-ink-dim">{final ? '' : 'session may still be open - '}fetched {relativeTime(lastUpdated)}</p>}
    </div>
  );
}
