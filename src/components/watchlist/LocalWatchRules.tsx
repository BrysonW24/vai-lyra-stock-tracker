'use client';

import { RuleTile } from '@/components/TapTip';
import { APPROACHING_RULE, nearPriceLevel } from '@/lib/watchlist-rule';
import { useEffect, useState } from 'react';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT, type LocalWatchItem } from '@/lib/local-watchlist';
import { buildLocalWatchlistRows } from '@/lib/local-dashboard';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { useSplitHistory } from '@/lib/use-split-history';
import type { SignalRow } from '@/types/scanner';

/** Solo's count tiles. The names themselves are rows on the one list (WatchTriggers). */
export function SoloWatchlistMetrics({ signals, simple = false }: { signals: SignalRow[]; simple?: boolean }) {
  const [items, setItems] = useState<LocalWatchItem[]>([]);
  const quotes = useSoloQuotes(signals);

  useEffect(() => {
    const sync = () => setItems(loadLocalWatchlist());
    sync();
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    return () => window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
  }, []);

  const splitHistory = useSplitHistory(items.filter((item) => item.targetBuyPrice).map((item) => item.symbol));
  const rows = buildLocalWatchlistRows(items, signals, quotes, splitHistory);
  if (simple) {
    return (
      <section className="grid grid-cols-2 gap-1.5" aria-label="Your watchlist in numbers">
        <RuleTile label="Watching" value={String(items.length)} tone="text-ink" rule="Names saved on this device." />
        <RuleTile label="Near your level" value={String(rows.filter(nearPriceLevel).length)} tone="text-accent" rule={APPROACHING_RULE} />
      </section>
    );
  }
  const approaching = rows.filter(
    (row) => row.triggerState === 'approaching',
  ).length;
  const triggered = rows.filter(
    (row) => row.triggerState === 'triggered',
  ).length;
  const withTargets = items.filter(
    (item) => typeof item.targetBuyPrice === 'number',
  ).length;

  const metrics = [
    ['Watching', String(items.length), 'text-ink'],
    ['With targets', String(withTargets), 'text-accent'],
    ['Approaching', String(approaching), 'text-accent'],
    ['Triggered', String(triggered), triggered ? 'text-positive' : 'text-ink-3'],
  ];

  return (
    <section className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
      {metrics.map(([label, value, tone]) => (
        <RuleTile key={label} label={label} value={value} tone={tone} rule={label === 'Approaching' ? APPROACHING_RULE : undefined} />
      ))}
    </section>
  );
}
