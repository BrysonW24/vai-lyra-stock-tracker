'use client';

import { useState } from 'react';
import { Sentences } from '@/components/Sentences';
import { LineChart } from '@/components/ScreenKitCards';
import { Chips } from '@/components/ScreenKitForms';
import { CHART_PACK } from '@/lib/economy/chart-pack-map';
import { periodLabel } from '@/lib/economy/period';
import { economySeriesById, publicationOf } from '@/lib/economy/series';
import type { EconomyIndicator } from '@/lib/economy/types';
import { labelOf, monthlyIndex, observation, readable, shortLabel } from './figure-words';

export const externalClass = 'inline-flex min-h-11 items-center gap-1 text-sub font-medium text-blue-info underline underline-offset-2';

/**
 * The five groups of explore-economy.html. Underemployment and participation are figures in
 * Unemployment's detail, and the contributions to growth in GDP growth's: one tap deeper.
 */
export const GROUPS = [
  { title: 'Rates and prices', ids: ['cashRate', 'cpi', 'bondYield10', 'homeLoanRate'] },
  { title: 'Growth', ids: ['gdp', 'gdpPerCapita', 'productivity', 'creditGrowth'] },
  { title: 'Jobs and pay', ids: ['unemployment', 'jobsGrowth', 'wages', 'realWages'] },
  { title: 'Households', ids: ['savingRatio', 'housePrices'] },
  { title: 'Trade and the dollar', ids: ['dollar', 'commodityPrices', 'termsOfTrade', 'currentAccount'] },
];

/** The underlying history records quarter-on-quarter moves even for a tile
 * headlined by an annual comparison. Always name the series actually drawn. */
export function IndicatorChart({ indicator: i, tiny = false, opened = false }: {
  indicator: EconomyIndicator;
  tiny?: boolean;
  /**
   * In an opened figure, as explore-economy.html frame 3 draws its chart card: the chart, the ranges under
   * it, the credit. The measure is named only when the chart draws another one than the figure above it
   * (a year's growth is drawn quarter by quarter), and the two end readings only when no range says how
   * far back the chart goes. Every reading stays one tap down, in View readings. The credit names the
   * publication, as drawn ("Source: ABS, Consumer Price Index, Oct 2026."); the series key is one tap
   * down, under What this measures.
   */
  opened?: boolean;
}) {
  // Frame 3 draws the chart at 3 years; a shorter history shows all of it.
  const [range, setRange] = useState('3');
  if (!readable(i)) return null;
  const history = (i.chartHistory ?? i.history).filter((item) => Number.isFinite(item.value));
  if (history.length < 2) return tiny ? null : <p className="text-sub text-ink-3">Not enough readings to draw a trend.</p>;
  const last = history[history.length - 1];
  const months = monthlyIndex(last.period) - monthlyIndex(history[0].period);
  const ranges = [1, 3, 10].filter((years) => years * 12 <= months)
    .map((y) => ({ value: String(y), label: y === 1 ? '1 year' : `${y} years` }));
  if (months % 12 || !ranges.some((r) => Number(r.value) * 12 === months)) ranges.push({ value: 'all', label: 'All' });
  const chosen = ranges.some((r) => r.value === range) ? range : 'all';
  const shown = tiny ? history.slice(-8) : chosen === 'all' ? history
    : history.filter((item) => monthlyIndex(last.period) - monthlyIndex(item.period) <= Number(chosen) * 12);
  if (shown.length < 2) return <p className="text-sub text-ink-3">Not enough readings for this range.</p>;
  const first = shown[0];
  const values = shown.map((point) => point.value);
  const basis = i.unit === 'yearChange' ? 'Change over the year' : i.unit === 'percentChange' ? 'Quarterly change' : i.unit === 'points' ? 'Contribution in percentage points' : i.id === 'cashRate' ? 'Monthly average' : labelOf(i);
  const label = `${basis} from ${observation(i, first.value)} in ${periodLabel(first.period)} to ${observation(i, last.value)} in ${periodLabel(last.period)}`;
  if (tiny) return <span aria-hidden className="block w-full [&>svg]:h-[22px] [&_polyline]:stroke-[1.6px]"><LineChart values={values} label={label} /></span>;
  const chips = ranges.length > 1 ? <Chips label={`Range for ${labelOf(i)}`} options={ranges} value={chosen} onChange={setRange} /> : null;
  const spanSaid = chips !== null && chosen !== 'all';
  // The key leads with its agency ("RBA f11.1 FXRUSD"), which the credit has just named.
  const key = i.seriesKey.startsWith(`${i.agency} `) ? i.seriesKey.slice(i.agency.length + 1) : i.seriesKey;
  // A figure worked out from two series (what pay buys) has no one publication, so it keeps its key.
  const def = economySeriesById(i.id);
  const published = (def && publicationOf(def)) ?? key;
  // Read from an RBA table in the ABS's place: the credit names both, as each asks to be.
  const credit = i.kept?.via ? `${i.agency}, through RBA table ${i.kept.via}, ${shortLabel(last.period)}`
    : `${i.agency}, ${opened ? `${published}, ${shortLabel(last.period)}` : `${i.seriesKey}, ${periodLabel(last.period)}`}`;
  return (
    <figure className="min-w-0 space-y-2">
      {opened && basis === labelOf(i) ? null : <p className="text-sub font-semibold text-ink">{basis}</p>}
      {opened ? null : chips}
      <LineChart values={values} label={label} />
      {opened ? chips : null}
      {opened && spanSaid ? null : (
        <div className="flex flex-wrap justify-between gap-2 text-xs tabular-nums text-ink-2">
          <span>{periodLabel(first.period)} · {observation(i, first.value)}</span>
          <span>{periodLabel(last.period)} · {observation(i, last.value)}</span>
        </div>
      )}
      <figcaption className="break-words text-xs text-ink-3">
        {/* Frame 3's credit, one sentence to a line, naming the publication and the period in the render's short form ("Oct 2026"). */}
        <Sentences plain headline={`Lyra's chart from ${i.agency} data.`} lines={[`Source: ${credit}.`]} />
      </figcaption>
      <details>
        <summary className="min-h-11 cursor-pointer py-3 text-sub text-blue-info">View readings</summary>
        <dl className="divide-y divide-line text-sub">
          {shown.slice().reverse().map((point) => (
            <div key={point.period} className="flex justify-between gap-2 py-1">
              <dt>{periodLabel(point.period)}</dt><dd className="font-mono">{observation(i, point.value)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </figure>
  );
}

/**
 * Where a series sits in the RBA Chart Pack (chart-pack-map.ts): the chart that Lyra draws it in,
 * its section, and how many of that section's charts Lyra draws, for "In the Chart Pack".
 */
export function packPlace(id: string) {
  for (const section of CHART_PACK) {
    const chart = section.charts.find((c) => c.drawn.includes(id));
    if (chart) return { slug: section.slug, section: section.title, chart: chart.title, drawn: section.charts.filter((c) => c.drawn.length > 0).length };
  }
  return undefined;
}
