'use client';

import { SoloAlertsLine } from '@/components/watchlist/BookAlerts';
import { CountLine, STRONG_RULE, strongCount, type Count } from '@/components/watchlist/WatchlistCounts';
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
  const near = rows.filter(nearPriceLevel).length;
  // A name saved with no level is not in the level rows, so its score is read from the scan itself.
  const bySymbol = new Map(signals.map((signal) => [signal.symbol, signal]));
  const strong = strongCount(items.map((item) => {
    const signal = bySymbol.get(item.symbol);
    return { scanned: signal != null && signal.close > 0 && !signal.sample, signalScore: signal?.score ?? Number.NaN };
  }));
  const watching: Count = { label: 'Watching', value: String(items.length), rule: 'Names saved on this device.' };
  const nearCount: Count = { label: 'Near your level', value: String(near), rule: APPROACHING_RULE };
  const strongLine: Count = { label: 'Strong', value: String(strong), rule: STRONG_RULE };
  if (items.length === 0) return null;
  const triggered = rows.filter((row) => row.triggerState === 'triggered').length;
  return (
    <>
      <CountLine
        watching={items.length}
        near={near}
        strong={strong}
        counts={simple ? [watching, nearCount, strongLine] : [
          watching,
          nearCount,
          strongLine,
          { label: 'With targets', value: String(items.filter((item) => typeof item.targetBuyPrice === 'number').length), rule: 'Names where you set a price level.' },
          { label: 'Approaching', value: String(rows.filter((row) => row.triggerState === 'approaching').length), rule: APPROACHING_RULE },
          { label: 'Triggered', value: String(triggered), rule: 'Names whose price or score has reached the level you set.' },
        ]}
      />
      <SoloAlertsLine />
    </>
  );
}
