'use client';

import { useEffect, useState } from 'react';
import { PriceLine } from '@/components/visual/SharedVisuals';
import { SourceLink } from '@/components/SourceLink';
import { yahooHistoryUrl } from '@/lib/source-urls';
import { readLevel } from '@/lib/level-splits';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT, type LocalWatchItem } from '@/lib/local-watchlist';
import { currencyForSymbol } from '@/lib/symbols';
import { useSplitHistory } from '@/lib/use-split-history';
import type { DailyPriceSeries } from '@/lib/live-signals';

interface TickerMonthPriceProps {
  symbol: string;
  series?: DailyPriceSeries;
  solo?: boolean;
  accountLevel?: number;
  accountLevelNote?: string;
}

export function TickerMonthPrice({ symbol, series, solo = false, accountLevel, accountLevelNote }: TickerMonthPriceProps) {
  const [watchRule, setWatchRule] = useState<LocalWatchItem>();
  const hasSeries = Boolean(series && series.points.length >= 2);
  const sameCurrency = series?.currency === currencyForSymbol(symbol);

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
  const level = sameCurrency ? (solo ? localLevel?.level ?? undefined : accountLevel) : undefined;
  const note = sameCurrency ? (solo ? localLevel?.note : accountLevelNote) : undefined;

  return (
    <section className="terminal-panel rounded-panel p-3" aria-labelledby="ticker-month-price">
      <h2 id="ticker-month-price" className="text-sm font-semibold text-ink">One month of daily prices</h2>
      {series && series.points.length >= 2 ? (
        <>
          <p className="text-xs text-ink-2">Daily prices through the last available completed session.</p>
          {/* Row 525: the chart's source opens the original price history, not just its name in words. */}
          <SourceLink name="Yahoo Finance price history" href={yahooHistoryUrl(symbol)} className="-ml-2" />
          <PriceLine points={series.points} currency={series.currency} level={level} />
          {note && <p className="mt-2 text-xs text-ink-2">{note}</p>}
        </>
      ) : <p className="text-sm text-ink-2">Daily price history is unavailable here.</p>}
    </section>
  );
}
