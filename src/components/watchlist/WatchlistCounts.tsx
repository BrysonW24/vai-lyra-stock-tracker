'use client';

import { Tag } from '@/components/ScreenKit';
import { APPROACHING_RULE, nearPriceLevel } from '@/lib/watchlist-rule';

interface Row {
  triggerState?: string | null;
  scanned?: boolean;
  signalScore: number;
  targetBuyZone?: number | null;
  currentPrice?: number | null;
  distanceToTarget?: number | null;
  levelUnchecked?: boolean;
}

/** One count a reader can open: its name, its figure and what it counts. */
export interface Count {
  label: string;
  value: string;
  rule: string;
}

/**
 * The count line: how many names, a tag for what is near, and every count with what it counts
 * behind one tap (rows 425 and 543, audit V4-021).
 */
export function CountLine({ watching, near, triggered = 0, counts }: { watching: number; near: number; triggered?: number; counts: Count[] }) {
  return (
    <details className="group" data-watch-counts aria-label="Your watchlist in numbers">
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-end gap-2 [&::-webkit-details-marker]:hidden">
        {/* Not HeadlineFigure: its label is 11px, under the phone floor. */}
        <span>
          <span className="block text-sm text-ink-3" data-count-label>
            Watching
          </span>
          <span className="block font-mono text-[34px] font-semibold leading-none tabular-nums text-ink">{watching}</span>
        </span>
        {near > 0 ? <Tag kind="caution">{`${near} near your level`}</Tag> : null}
        {triggered > 0 ? <Tag kind="good">{`${triggered} rule met`}</Tag> : null}
        <span className="text-sm text-blue-info">What these count</span>
      </summary>
      <dl className="mt-2 space-y-2 text-sm">
        {counts.map((count) => (
          <div key={count.label}>
            <dt className="flex justify-between gap-3 font-semibold text-ink">
              <span data-count-label>{count.label}</span>
              <span className="font-mono tabular-nums">{count.value}</span>
            </dt>
            <dd className="text-xs text-ink-3">{count.rule}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/**
 * An account's counts (row 425, audit V4-021): shown only once there is something to count.
 */
export function WatchlistCounts({ rows, simple = false }: { rows: readonly Row[]; simple?: boolean }) {
  if (rows.length === 0) return null;
  const near = rows.filter(nearPriceLevel).length;
  const triggered = rows.filter((row) => row.triggerState === 'triggered').length;
  const watching: Count = { label: 'Watching', value: String(rows.length), rule: 'Every name on your watchlist.' };
  const nearCount: Count = { label: 'Near your level', value: String(near), rule: APPROACHING_RULE };
  if (simple) return <CountLine watching={rows.length} near={near} counts={[watching, nearCount]} />;
  const scoredRows = rows.filter((row) => row.scanned !== false && Number.isFinite(row.signalScore));
  const best = scoredRows.length > 0 ? Math.max(...scoredRows.map((row) => row.signalScore)) : null;
  return (
    <CountLine
      watching={rows.length}
      near={near}
      triggered={triggered}
      counts={[
        watching,
        nearCount,
        { label: 'Approaching', value: String(rows.filter((row) => row.triggerState === 'approaching').length), rule: APPROACHING_RULE },
        { label: 'Triggered', value: String(triggered), rule: 'Names whose price or score has reached the level you set.' },
        { label: 'Best setup', value: best === null ? '-' : String(best), rule: 'The highest Setup score among names with a measured score. A dash means none is scored yet. A hand-added account name can use its personal alert scan score.' },
        { label: 'Scored', value: String(scoredRows.length), rule: 'Your names that Lyra scans and scores. The rest are priced but not scored.' },
      ]}
    />
  );
}
