import { PriceLine } from '@/components/visual/SharedVisuals';
import type { DailyPriceSeries } from '@/lib/live-signals';

export function TickerMonthPrice({ series }: { series?: DailyPriceSeries }) {
  return (
    <section className="terminal-panel rounded-panel p-3" aria-labelledby="ticker-month-price">
      <h2 id="ticker-month-price" className="text-sm font-semibold text-ink">One month of daily prices</h2>
      {series && series.points.length >= 2 ? (
        <>
          <p className="text-xs text-ink-2">Yahoo Finance · daily prices through the last available completed session</p>
          <PriceLine points={series.points} currency={series.currency} />
        </>
      ) : <p className="text-sm text-ink-2">Daily price history is unavailable here.</p>}
    </section>
  );
}
