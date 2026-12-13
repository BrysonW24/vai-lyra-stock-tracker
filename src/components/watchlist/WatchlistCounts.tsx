'use client';

import { RuleTile } from '@/components/TapTip';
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

/**
 * The watchlist's count tiles in an account (row 425, audit V4-021): shown only once there is
 * something to count, and every tile says what it counts with one tap.
 */
export function WatchlistCounts({ rows, simple = false }: { rows: readonly Row[]; simple?: boolean }) {
  if (rows.length === 0) return null;
  if (simple) {
    const near = rows.filter(nearPriceLevel).length;
    return (
      <section className="grid grid-cols-2 gap-1.5" aria-label="Your watchlist in numbers">
        <RuleTile label="Watching" value={String(rows.length)} tone="text-ink" rule="Every name on your watchlist." />
        <RuleTile label="Near your level" value={String(near)} tone="text-accent" rule={APPROACHING_RULE} />
      </section>
    );
  }
  const approaching = rows.filter((row) => row.triggerState === 'approaching').length;
  const triggered = rows.filter((row) => row.triggerState === 'triggered').length;
  const scoredRows = rows.filter((row) => row.scanned !== false && Number.isFinite(row.signalScore));
  const scored = scoredRows.length;
  const best = scored > 0 ? Math.max(...scoredRows.map((row) => row.signalScore)) : null;
  const tiles: [string, string, string, string][] = [
    ['Watching', String(rows.length), 'text-ink', 'Every name on your watchlist.'],
    ['Approaching', String(approaching), 'text-accent', APPROACHING_RULE],
    ['Triggered', String(triggered), triggered > 0 ? 'text-positive' : 'text-ink-3', 'Names whose price or score has reached the level you set.'],
    ['Best setup', best === null ? '-' : String(best), best === null ? 'text-ink-3' : 'text-ink', 'The highest Setup score among names with a measured score. A dash means none is scored yet. A hand-added account name can use its personal alert scan score.'],
    ['Scored', String(scored), 'text-blue-focus', 'Your names that Lyra scans and scores. The rest are priced but not scored.'],
  ];
  return (
    <section className="grid grid-cols-2 gap-1.5 min-[400px]:grid-cols-3 md:grid-cols-4 xl:grid-cols-6" aria-label="Your watchlist in numbers">
      {tiles.map(([label, value, tone, rule]) => (
        <RuleTile key={label} label={label} value={value} tone={tone} rule={rule} />
      ))}
    </section>
  );
}
