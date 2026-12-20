'use client';

import { useState } from 'react';
import { LineChart } from '@/components/ScreenKitCards';
import { Chips } from '@/components/ScreenKitForms';
import { periodEndMonth, periodLabel } from '@/lib/economy/period';
import type { EconomyIndicator } from '@/lib/economy/types';
import { primaryFigure } from './economy-format';

export const PACK_HOME = 'https://www.rba.gov.au/chart-pack/';
export const PACK_PDF = `${PACK_HOME}pdf/chart-pack.pdf`;
export const externalClass = 'inline-flex min-h-11 items-center gap-1 text-sub font-medium text-blue-info underline underline-offset-2';

export const GROUPS = [
  { title: 'Rates and prices', ids: ['cashRate', 'cpi', 'bondYield10', 'homeLoanRate', 'housePrices'] },
  { title: 'Growth', ids: ['gdp', 'gdpPerCapita', 'productivity', 'creditGrowth'] },
  { title: 'Jobs and pay', ids: ['unemployment', 'jobsGrowth', 'hoursWorked', 'wages', 'realWages', 'underemployment', 'participation'] },
  { title: 'Households', ids: ['savingRatio', 'incomePerCapita'] },
  { title: 'Trade and the dollar', ids: ['dollar', 'commodityPrices', 'termsOfTrade', 'currentAccount'] },
  { title: 'Contributions to GDP growth', ids: ['contribHousehold', 'contribGovernment', 'contribPublicInvestment', 'contribPrivateInvestment', 'contribExports'] },
];

const LABELS: Record<string, string> = {
  cashRate: 'Cash rate', cpi: 'Inflation', cpiTrimmed: 'Trimmed mean', gdp: 'GDP growth', gdpPerCapita: 'GDP per person',
  productivity: 'Output per hour', realWages: 'What pay buys', wages: 'Wages', savingRatio: 'Household saving',
  incomePerCapita: 'Income per person', contribHousehold: 'Household spending', contribGovernment: 'Government services',
  contribPublicInvestment: 'Public investment', contribPrivateInvestment: 'Private investment', contribExports: 'Exports',
};

export function labelOf(i: EconomyIndicator) {
  return LABELS[i.id] ?? i.label;
}

export function available(i: EconomyIndicator | undefined): i is EconomyIndicator {
  return !!i && i.provenance === 'live' && Number.isFinite(i.value);
}

/** Preserve the exact reporting period. A quarter's change and its annual change
 * can only share a tile if the published levels end in that same quarter. */
function annual(i: EconomyIndicator) {
  return Number.isFinite(i.annual) && i.annualSpan.endsWith(i.period);
}

export function observation(i: EconomyIndicator, value: number) {
  return primaryFigure({ ...i, value, annual: Number.NaN });
}

export function amount(i: EconomyIndicator) {
  return annual(i) ? primaryFigure(i).replace(' over the year', '') : observation(i, i.value);
}

export function when(i: EconomyIndicator) {
  const yearly = annual(i) || i.unit === 'yearChange' || ['cpi', 'cpiTrimmed', 'wages', 'realWages', 'population'].includes(i.id);
  const short = periodLabel(i.period).replace(/^(\w{3})\w+/, '$1').replace('quarter', 'qtr');
  return yearly ? `Year to ${short}` : short;
}

export function companion(i: EconomyIndicator, indicators: EconomyIndicator[]) {
  if (i.id === 'cpi' || i.id === 'gdpPerCapita') {
    const other = indicators.find(({ id }) => id === (i.id === 'cpi' ? 'cpiTrimmed' : 'population'));
    if (available(other)) {
      const period = i.period === other.period ? '' : ` (${when(other).replace('Year to ', '')})`;
      return `${i.id === 'cpi' ? 'Trimmed mean' : 'Population'} ${amount(other)}${period}`;
    }
  }
  if (annual(i)) return `${observation(i, i.value)} in the quarter`;
  if (i.id === 'realWages') return 'After inflation';
  if (!Number.isFinite(i.previous)) return '';
  const previous = observation(i, i.previous);
  return previous === observation(i, i.value) ? 'No change' : `Was ${previous}`;
}

function monthlyIndex(period: string) {
  const [year, month] = periodEndMonth(period).split('-').map(Number);
  return year * 12 + month;
}

/** The underlying history records quarter-on-quarter moves even for a tile
 * headlined by an annual comparison. Always name the series actually drawn. */
export function IndicatorChart({ indicator: i, tiny = false }: { indicator: EconomyIndicator; tiny?: boolean }) {
  const [range, setRange] = useState('1');
  if (!available(i)) return null;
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
  return (
    <figure className="min-w-0 space-y-2">
      <p className="text-sub font-semibold text-ink">{basis}</p>
      {ranges.length > 1 && <Chips label={`Range for ${labelOf(i)}`} options={ranges} value={chosen} onChange={setRange} />}
      <LineChart values={values} label={label} />
      <div className="flex flex-wrap justify-between gap-2 text-xs tabular-nums text-ink-2">
        <span>{periodLabel(first.period)} · {observation(i, first.value)}</span>
        <span>{periodLabel(last.period)} · {observation(i, last.value)}</span>
      </div>
      <figcaption className="break-words text-xs text-ink-3">
        Lyra chart from {i.agency} data · {i.seriesKey} · {periodLabel(last.period)}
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

// The reviewed Chart Pack index is a guide to matching series, not a claim
// that we have fetched a particular edition or can reproduce every line.
const PACK = [
  { section: 'Australian Growth', ids: ['gdp', ...(GROUPS.find((g) => g.title === 'Contributions to GDP growth')?.ids ?? [])], match: 'GDP Growth and Contributions to GDP Growth' },
  { section: 'Australian Inflation', ids: ['cpi', 'cpiTrimmed'], match: 'Consumer Price Inflation and Measures of Underlying Inflation' },
  { section: 'Household Sector', ids: ['savingRatio'], match: 'Household Income and Consumption' },
  { section: 'Labour Market', ids: ['wages', 'participation', 'jobsGrowth', 'hoursWorked', 'unemployment', 'underemployment'], match: 'Wage Price Index Growth, employment, participation and labour underutilisation' },
  { section: 'Interest Rates', ids: ['cashRate'], match: 'Australian Cash Rate Target' },
];

export function matchingSection(id: string) {
  return PACK.find((item) => item.ids.includes(id))?.section;
}

export function ChartPack({ indicators, initial }: { indicators: EconomyIndicator[]; initial?: string }) {
  return (
    <>
      <p className="text-sub text-ink-2">Lyra draws selected series from ABS and RBA data.<br />The PDF includes the full set of charts.</p>
      {PACK.map(({ section, ids, match }) => {
        const series = indicators.filter((i) => ids.includes(i.id) && available(i));
        return (
          <details key={section} open={initial === section} className="terminal-panel rounded-card px-[14px]">
            <summary className="min-h-11 cursor-pointer py-3 text-body font-semibold text-ink">{section} · {series.length} series</summary>
            <p className="text-xs text-ink-3">Related Chart Pack figures · {match}</p>
            {series.map((i) => (
              <div key={i.id} className="mt-3 border-t border-line py-2">
                <h3 className="mb-1 text-body font-semibold text-ink">{labelOf(i)} · {amount(i)}</h3>
                <p className="mb-2 text-xs text-ink-3">{when(i)}</p>
                <IndicatorChart indicator={i} />
                <a className={externalClass} href={i.sourceUrl} target="_blank" rel="noopener noreferrer">{i.agency} release</a>
              </div>
            ))}
            {!series.length && <p className="py-3 text-sub text-ink-3">No matching series loaded.</p>}
          </details>
        );
      })}
      <a className={externalClass} href={PACK_PDF} target="_blank" rel="noopener noreferrer">Open the RBA PDF</a>
    </>
  );
}
