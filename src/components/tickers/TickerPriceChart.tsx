'use client';

import { useState } from 'react';
import { LineChart } from '@/components/ScreenKitCards';
import { Segmented } from '@/components/ScreenKitForms';
import { useChartLevel } from '@/components/tickers/useChartLevel';
import { formatCurrency } from '@/lib/format';
import { DEFAULT_PRICE_RANGE, PRICE_RANGES, pointsWithin, type PriceRange } from '@/lib/price-range';
import type { DailyPriceSeries } from '@/lib/live-signals';

/**
 * The chart in the ticker page's price card, as mockups/ticker.html draws it: the daily closes as a line with no
 * axes (green when the range ends up, red when it ends down), the reader's own level dashed, and 1W / 1M / 3M / 1Y
 * under it, 1M when the page opens. Under two closes in the series, nothing is drawn: no chart and no range.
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
  if (!series || series.points.length < 2) return null;
  const chosen = PRICE_RANGES.find((option) => option.value === range) ?? PRICE_RANGES[1];
  const points = pointsWithin(series.points, chosen.days);
  const first = points[0];
  const last = points.at(-1);
  const label =
    first && last && points.length >= 2
      ? `${symbol} daily closes over ${chosen.words}, from ${formatCurrency(first.value, series.currency)} to ${formatCurrency(last.value, series.currency)}`
      : `${symbol} daily closes over ${chosen.words}`;
  return (
    <div className="mt-[12px]" data-testid="ticker-price-chart">
      <LineChart values={points.map((point) => point.value)} label={label} height={120} tone="range" level={level ?? null} />
      <div className="mt-[8px]">
        <Segmented
          label="Price range"
          value={range}
          onChange={setRange}
          options={PRICE_RANGES.map((option) => ({ value: option.value, label: option.label }))}
        />
      </div>
    </div>
  );
}
