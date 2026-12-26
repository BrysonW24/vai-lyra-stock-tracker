'use client';

import { useState } from 'react';
import { LineChart } from '@/components/ScreenKitCards';
import { Segmented } from '@/components/ScreenKitForms';
import { useChartLevel } from '@/components/tickers/useChartLevel';
import { formatSharePrice } from '@/lib/format';
import { DEFAULT_PRICE_RANGE, PRICE_RANGES, canDrawAnyRange, rangeRead, type PriceRange } from '@/lib/price-range';
import type { DailyPriceSeries } from '@/lib/live-signals';

/**
 * The chart in More about's daily prices, as mockups/ticker.html drew it on the price card (ticker-v3.html keeps one
 * small line there, `LastMonthLine`): the daily closes as a line with no
 * axes (green when the range ends up, red when it ends down), the reader's own level dashed, and 1W / 1M / 3M / 1Y
 * under it, 1M when it opens. When a range cannot be drawn (under two closes, or closes without a currency)
 * one line says so in the chart's place. When the closes start later than the range, the span is named ("Since
 * 14 Oct"), so 3M and 1Y never draw the same line under a year's name. A read that failed draws nothing here: the
 * page's red notice says it failed.
 */
export function TickerPriceChart({
  symbol,
  series,
  solo = false,
  accountLevel,
}: {
  symbol: string;
  series?: DailyPriceSeries;
  solo?: boolean;
  accountLevel?: number;
}) {
  const [range, setRange] = useState<PriceRange>(DEFAULT_PRICE_RANGE);
  const { level } = useChartLevel({ symbol, series, solo, accountLevel });
  if (!series) return null;
  const chosen = PRICE_RANGES.find((option) => option.value === range) ?? PRICE_RANGES[1];
  const read = rangeRead(series, chosen.days);
  // Another range can only help when the read itself holds two priced closes.
  const pickable = canDrawAnyRange(series);
  return (
    <div className="mt-[12px]" data-testid="ticker-price-chart">
      {read.kind === 'too-few' ? (
        <p className={`text-sub text-ink-2 ${pickable ? 'flex h-[120px] items-center' : ''}`}>Too few closes to draw this range.</p>
      ) : (
        <>
          <LineChart
            values={read.points.map((point) => point.value)}
            label={`${symbol} daily closes ${read.since ? `since ${read.since}` : `over ${chosen.words}`}, from ${formatSharePrice(read.points[0]!.value, series.currency)} to ${formatSharePrice(read.points.at(-1)!.value, series.currency)}`}
            height={120}
            tone="range"
            level={level ?? null}
          />
          {read.since ? <p className="mt-[4px] text-xs text-ink-3">Since {read.since}</p> : null}
        </>
      )}
      {pickable ? (
        <div className="mt-[8px]">
          <Segmented
            label="Price range"
            value={range}
            onChange={setRange}
            options={PRICE_RANGES.map((option) => ({ value: option.value, label: option.label }))}
          />
        </div>
      ) : null}
    </div>
  );
}
