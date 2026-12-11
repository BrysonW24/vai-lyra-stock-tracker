'use client';

import { RuleTile } from '@/components/TapTip';
import { APPROACHING_RULE } from '@/lib/watchlist-rule';

interface Row {
  triggerState?: string | null;
  scanned?: boolean;
  signalScore: number;
}

/**
 * The watchlist's count tiles in an account (row 425, audit V4-021): shown only once there is
 * something to count, and every tile says what it counts with one tap.
 */
export function WatchlistCounts({ rows }: { rows: readonly Row[] }) {
  if (rows.length === 0) return null;
  const approaching = rows.filter((row) => row.triggerState === 'approaching').length;
  const triggered = rows.filter((row) => row.triggerState === 'triggered').length;
  const scored = rows.filter((row) => row.scanned !== false).length;
  const best = Math.max(...rows.map((row) => row.signalScore), 0);
  const tiles: [string, string, string, string][] = [
    ['Watching', String(rows.length), 'text-ink', 'Every name on your watchlist.'],
    ['Approaching', String(approaching), 'text-accent', APPROACHING_RULE],
    ['Triggered', String(triggered), triggered > 0 ? 'text-positive' : 'text-ink-3', 'Names whose price or score has reached the level you set.'],
    ['Best setup', String(best), 'text-ink', 'The highest setup score (0-100) among your names in the last scan.'],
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
