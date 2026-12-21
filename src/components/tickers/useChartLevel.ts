'use client';

import { useEffect, useState } from 'react';
import { readLevel } from '@/lib/level-splits';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT, type LocalWatchItem } from '@/lib/local-watchlist';
import { tradeCurrency } from '@/lib/symbols';
import { useSplitHistory } from '@/lib/use-split-history';
import type { DailyPriceSeries } from '@/lib/live-signals';

/**
 * The reader's own price level for a chart of a name's closes, and the line that goes with it. An account's
 * level comes checked from the server; on Solo the rule kept in this browser is checked here against split
 * history first. A level in another currency than the closes is never drawn. Shared by the ticker page's price
 * card and More about's month of prices, so both draw the same level.
 */
export function useChartLevel({
  symbol,
  series,
  solo = false,
  accountLevel,
  accountLevelNote,
}: {
  symbol: string;
  series?: DailyPriceSeries;
  solo?: boolean;
  accountLevel?: number;
  accountLevelNote?: string;
}): { level?: number; note?: string } {
  const [watchRule, setWatchRule] = useState<LocalWatchItem>();
  const hasSeries = Boolean(series && series.points.length >= 2);
  const sameCurrency = series?.currency === tradeCurrency(symbol);

  useEffect(() => {
    if (!solo || !hasSeries || !sameCurrency) return;
    const sync = () => setWatchRule(loadLocalWatchlist().find((item) => item.symbol === symbol));
    sync();
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    return () => window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
  }, [symbol, solo, hasSeries, sameCurrency]);

  const target = solo && hasSeries && sameCurrency && watchRule?.symbol === symbol ? watchRule.targetBuyPrice : undefined;
  const hasTarget = target != null && Number.isFinite(target) && target > 0;
  const splitHistory = useSplitHistory(hasTarget ? [symbol] : []);
  const localLevel = hasTarget && watchRule ? readLevel(symbol, target, watchRule.levelSetAt, splitHistory(symbol)) : null;
  return {
    level: sameCurrency ? (solo ? localLevel?.level ?? undefined : accountLevel) : undefined,
    note: sameCurrency ? (solo ? localLevel?.note ?? undefined : accountLevelNote) : undefined,
  };
}
