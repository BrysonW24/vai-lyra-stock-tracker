'use client';

import { PriceLine } from '@/components/visual/SharedVisuals';
import { SourceLink } from '@/components/SourceLink';
import { useChartLevel } from '@/components/tickers/useChartLevel';
import { yahooHistoryUrl } from '@/lib/source-urls';
import { pointsWithin } from '@/lib/price-range';
import type { DailyPriceSeries } from '@/lib/live-signals';

interface TickerMonthPriceProps {
  symbol: string;
  series?: DailyPriceSeries;
  solo?: boolean;
  accountLevel?: number;
  accountLevelNote?: string;
}

export function TickerMonthPrice({ symbol, series: year, solo = false, accountLevel, accountLevelNote }: TickerMonthPriceProps) {
  // The engine passes a year of closes for the ticker page's price card; this table is the last month of them.
  const series = year ? { ...year, points: pointsWithin(year.points, 30) } : undefined;
  const { level, note } = useChartLevel({ symbol, series, solo, accountLevel, accountLevelNote });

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
