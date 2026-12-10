import { relativeTime } from '@/lib/format';

/**
 * Says what the price IS as of (the latest daily close), with when it was fetched in small print -
 * "read 28 seconds ago" on yesterday's close read as a live quote. On the account build the tile is
 * the last scan time, as before.
 */
export function PriceAsOfTile({ daily, sample, lastUpdated }: { daily: boolean; sample: boolean; lastUpdated: string }) {
  return (
    <div className="rounded-cell border border-line-strong bg-panel p-2">
      <p className="truncate text-[9px] uppercase tracking-[0.12em] text-ink-3">{daily ? 'Price as of' : 'Last scan'}</p>
      <p className="truncate text-sm font-semibold md:text-base">
        {daily && sample ? 'Sample, not read' : daily ? 'Latest daily close' : relativeTime(lastUpdated)}
      </p>
      {daily && !sample && <p className="truncate text-[9px] text-ink-dim">fetched {relativeTime(lastUpdated)}</p>}
    </div>
  );
}
