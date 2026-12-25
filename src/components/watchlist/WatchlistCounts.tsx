'use client';

import { STRONG_SCORE } from '@/lib/score-bands';
import { APPROACHING_RULE, nearPriceLevel } from '@/lib/watchlist-rule';
import { isKnown } from '@/lib/score-words';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';

interface Row {
  triggerState?: string | null;
  scanned?: boolean;
  /** null = no score yet. */
  signalScore: number | null;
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
export function strongCount(rows: ReadonlyArray<{ scanned?: boolean; signalScore: number | null }>): number {
  return rows.filter((row) => row.scanned !== false && isKnown(row.signalScore) && row.signalScore >= STRONG_SCORE).length;
}

/** The line under the page's name: "4 names · 1 near your level · 1 strong". A count of none is left out. */
export function countWords(watching: number, near: number, strong: number): string {
  return [
    `${watching} ${watching === 1 ? 'name' : 'names'}`,
    ...(near > 0 ? [`${near} near your level`] : []),
    ...(strong > 0 ? [`${strong} strong`] : []),
  ].join(' \u00b7 ');
}

/**
 * The count line, as the v3 review draws it (money screens, 4: names before forms): one muted line
 * under the page's name saying how many names, how many are near your level and how many are strong,
 * with every count and what it counts behind one tap (rows 425 and 543, audit V4-021). It filters nothing.
 */
export function CountLine({ watching, near, strong = 0, counts }: { watching: number; near: number; strong?: number; counts: Count[] }) {
  return (
    <>
      <details className="group" data-watch-counts aria-label="Your watchlist in numbers">
        <summary className="flex min-h-11 cursor-pointer list-none items-center [&::-webkit-details-marker]:hidden">
          <span data-count-words className="min-w-0 text-sub text-ink-3">{countWords(watching, near, strong)}</span>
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
      <ScoreLabel />
    </>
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
  const scores = rows.flatMap((row) => (row.scanned !== false && isKnown(row.signalScore) ? [row.signalScore] : []));
  const best = scores.length > 0 ? Math.max(...scores) : null;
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
        { label: 'Scored', value: String(scores.length), rule: 'Your names that Lyra scans and scores. The rest are priced but not scored.' },
      ]}
    />
  );
}
