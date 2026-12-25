'use client';

import { useState } from 'react';
import { Segmented } from '@/components/ScreenKitForms';
import { PriceChart } from '@/components/ScreenKitPrice';
import { markWords, priceMarks } from '@/components/tickers/candles';
import { useChartLevel } from '@/components/tickers/useChartLevel';
import { formatSharePrice } from '@/lib/format';
import type { DailyPriceSeries } from '@/lib/live-signals';
import { PRICE_RANGES, canDrawAnyRange, rangeRead, type PriceRange } from '@/lib/price-range';

/** The ranges the first view offers, as the v3 review draws them. A week is on More about. */
const LEAD_RANGES = PRICE_RANGES.filter((range) => range.value !== '1W');
const OPENS_ON: PriceRange = '1M';

/** "24 Nov", or "24 Nov 2025" when the year is not the newest close's year. */
function dayWords(date: string, newest: string): string {
  const sameYear = date.slice(0, 4) === newest.slice(0, 4);
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC' });
}

/**
 * The chart the stock page leads with (v3 review, money screens, 2): the daily closes with their prices down the
 * side and three days along the foot, 1M / 3M / 1Y, and the reader's own level and the price they paid dashed
 * across it and named under it. A line outside the range drawn is named with its price and said to be off the
 * chart, never moved onto it. With too few closes for any range nothing is drawn: the price above stands alone.
 */
export function TickerLeadChart({ symbol, series, solo = false, accountLevel, paid }: {
  symbol: string;
  series?: DailyPriceSeries;
  solo?: boolean;
  accountLevel?: number;
  /** What the reader paid a share, in the closes' currency (`pricePaid`). */
  paid?: number | null;
}) {
  const [range, setRange] = useState<PriceRange>(OPENS_ON);
  const { level } = useChartLevel({ symbol, series, solo, accountLevel });
  if (!series || !canDrawAnyRange(series)) return null;
  const chosen = LEAD_RANGES.find((option) => option.value === range) ?? LEAD_RANGES[0]!;
  const read = rangeRead(series, chosen.days);
  const money = (value: number) => formatSharePrice(value, series.currency);
  const lines = [
    ...(level != null && Number.isFinite(level) && level > 0 ? [{ name: 'Your level', value: level }] : []),
    ...(paid != null && Number.isFinite(paid) && paid > 0 ? [{ name: 'You paid', value: paid }] : []),
  ];
  let chart = <p className="flex h-[120px] items-center text-sub text-ink-2">Too few closes to draw this range.</p>;
  let offChart: string[] = [];
  if (read.kind === 'line') {
    const closes = read.points.map((point) => point.value);
    const low = Math.min(...closes);
    const high = Math.max(...closes);
    // A line within a tenth of the closes' own span widens the scale to hold it; one further off would flatten the price.
    const reach = (high - low || high * 0.02) * 1.1;
    const near = lines.filter((line) => line.value >= low - reach && line.value <= high + reach);
    offChart = lines.filter((line) => !near.includes(line)).map((line) => line.name);
    const marks = priceMarks(Math.min(low, ...near.map((line) => line.value)), Math.max(high, ...near.map((line) => line.value)));
    const newest = read.points.at(-1)!.date;
    const middle = read.points[Math.floor((read.points.length - 1) / 2)]!.date;
    const said = near.map((line) => `${line.name.toLowerCase()} ${money(line.value)}`).join(', ');
    chart = (
      <PriceChart
        points={closes}
        marks={marks}
        markWords={(mark) => markWords(mark, marks)}
        levels={near.map((line) => line.value)}
        days={[dayWords(read.points[0]!.date, newest), dayWords(middle, newest), dayWords(newest, newest)]}
        label={`${symbol} daily closes ${read.since ? `since ${read.since}` : `over ${chosen.words}`}, from ${money(closes[0]!)} to ${money(closes.at(-1)!)}${said ? `, with ${said}` : ''}`}
      />
    );
  }
  return (
    <div className="mt-[16px]" data-testid="ticker-lead-chart">
      {chart}
      {lines.length > 0 ? (
        <dl className="mt-[4px] flex flex-wrap gap-x-[16px] gap-y-[4px] text-sub" data-chart-lines>
          {lines.map((line) => (
            <div key={line.name} className="flex items-baseline gap-[6px]">
              <dt className="text-ink-3">{line.name}</dt>
              <dd className="tabular-nums text-ink">
                {money(line.value)}
                {offChart.includes(line.name) ? <span className="text-ink-3"> · off this chart</span> : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      <div className="mt-[8px]">
        <Segmented label="Price range" value={range} onChange={setRange} options={LEAD_RANGES.map((option) => ({ value: option.value, label: option.label }))} />
      </div>
    </div>
  );
}
