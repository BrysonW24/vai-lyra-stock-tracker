'use client';

import { Tag } from '@/components/ScreenKit';
import { STRONG_SCORE } from '@/lib/score-bands';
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

/** What the strong tag counts: a measured setup score at the strong line or over it, as the score chip says Strong. */
export const STRONG_RULE = `Names with a setup score of ${STRONG_SCORE} or more.`;

/** How many names carry a measured setup score of 75 or more; a name Lyra does not score is never counted. */
export function strongCount(rows: ReadonlyArray<{ scanned?: boolean; signalScore: number }>): number {
  return rows.filter((row) => row.scanned !== false && Number.isFinite(row.signalScore) && row.signalScore >= STRONG_SCORE).length;
}

/**
 * The count line: how many names, a tag for what is near your level and one for what is strong,
 * and every count with what it counts behind one tap (rows 425 and 543, audit V4-021). The tags
 * are not filters.
 */
export function CountLine({ watching, near, strong = 0, counts }: { watching: number; near: number; strong?: number; counts: Count[] }) {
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
        {strong > 0 ? <Tag kind="good">{`${strong} strong`}</Tag> : null}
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
  const strong = strongCount(rows);
  const watching: Count = { label: 'Watching', value: String(rows.length), rule: 'Every name on your watchlist.' };
  const nearCount: Count = { label: 'Near your level', value: String(near), rule: APPROACHING_RULE };
  const strongLine: Count = { label: 'Strong', value: String(strong), rule: STRONG_RULE };
  if (simple) return <CountLine watching={rows.length} near={near} strong={strong} counts={[watching, nearCount, strongLine]} />;
  const scoredRows = rows.filter((row) => row.scanned !== false && Number.isFinite(row.signalScore));
  const best = scoredRows.length > 0 ? Math.max(...scoredRows.map((row) => row.signalScore)) : null;
  return (
    <CountLine
      watching={rows.length}
      near={near}
      strong={strong}
      counts={[
        watching,
        nearCount,
        strongLine,
        { label: 'Approaching', value: String(rows.filter((row) => row.triggerState === 'approaching').length), rule: APPROACHING_RULE },
        { label: 'Triggered', value: String(triggered), rule: 'Names whose price or score has reached the level you set.' },
        { label: 'Best setup', value: best === null ? '-' : String(best), rule: 'The highest Setup score among names with a measured score. A dash means none is scored yet. A hand-added account name can use its personal alert scan score.' },
        { label: 'Scored', value: String(scoredRows.length), rule: 'Your names that Lyra scans and scores. The rest are priced but not scored.' },
      ]}
    />
  );
}
