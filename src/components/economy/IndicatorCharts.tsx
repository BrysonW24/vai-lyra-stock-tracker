'use client';

import { useState } from 'react';
import { Sentences } from '@/components/Sentences';
import { LineChart } from '@/components/ScreenKitCards';
import { Chips } from '@/components/ScreenKitForms';
import { CHART_PACK } from '@/lib/economy/chart-pack-map';
import { periodEndMonth, periodLabel } from '@/lib/economy/period';
import type { EconomyIndicator } from '@/lib/economy/types';
import { TWO_PLACES, primaryFigure } from './economy-format';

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

/** The number `amount` shows: the change over the year when the tile is headlined by it, else the latest. */
export function shownValue(i: EconomyIndicator) {
  return annual(i) ? i.annual : i.value;
}

/** The period in short words: "Oct 2026", "Sep qtr 2026". */
export function shortPeriod(i: EconomyIndicator) {
  return periodLabel(i.period).replace(/^(\w{3})\w+/, '$1').replace('quarter', 'qtr');
}

export function when(i: EconomyIndicator) {
  const yearly = annual(i) || i.unit === 'yearChange' || ['cpi', 'cpiTrimmed', 'wages', 'realWages', 'population'].includes(i.id);
  return yearly ? `Year to ${shortPeriod(i)}` : shortPeriod(i);
}

/** A tile's second line, and which way it moved for its colour: 1 up, -1 down, 0 when it names a series or did not move. */
export type SecondLine = { text: string; move: -1 | 0 | 1 };

/** Tiles that say what the figure is in place of a change, as explore-economy.html draws them. */
const NAMED: Record<string, string> = {
  homeLoanRate: 'Standard variable rate',
  commodityPrices: 'RBA index',
  termsOfTrade: 'Export against import prices',
  currentAccount: 'Share of GDP',
};

/** Tiles whose second line is another series: trimmed mean under inflation, population under GDP per person, hours worked under jobs growth. */
const COMPANION: Record<string, { id: string; label: string }> = {
  cpi: { id: 'cpiTrimmed', label: 'Trimmed mean' },
  gdpPerCapita: { id: 'population', label: 'Population' },
  jobsGrowth: { id: 'hoursWorked', label: 'Hours worked' },
};

/** Rates and shares quoted as a level, so a move is in percentage points ("Up 0.1 pts"). */
const LEVELS: ReadonlySet<string> = new Set(['cashRate', 'unemployment', 'underemployment', 'participation', 'savingRatio', 'bondYield10', 'homeLoanRate', 'currentAccount']);

const sign = (n: number): -1 | 0 | 1 => (n > 0 ? 1 : n < 0 ? -1 : 0);

/** The reading a month before the latest of a daily series; none when the history does not reach it. */
function monthBefore(i: EconomyIndicator) {
  const [year, month, day] = i.period.split('-').map(Number);
  if (!year || !month || !day) return undefined;
  const last = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
  const target = new Date(Date.UTC(year, month - 2, Math.min(day, last))).toISOString().slice(0, 10);
  const earliest = new Date(Date.parse(target) - 7 * 86_400_000).toISOString().slice(0, 10);
  const before = (i.chartHistory ?? i.history).filter((point) => Number.isFinite(point.value) && point.period <= target);
  const point = before[before.length - 1];
  return point && point.period >= earliest ? point : undefined;
}

/** How the latest reading differs from the one before, in the render's words. */
function moveLine(i: EconomyIndicator): SecondLine {
  if (i.unit === 'usd') {
    // The dollar is read daily, so it is compared with a month before, as drawn ("Up 1.2% in a month").
    const back = monthBefore(i);
    if (!back) return { text: '', move: 0 };
    const shown = Number(((i.value / back.value - 1) * 100).toFixed(1));
    return shown === 0
      ? { text: 'No change in a month', move: 0 }
      : { text: `${shown > 0 ? 'Up' : 'Down'} ${Math.abs(shown).toFixed(1)}% in a month`, move: sign(shown) };
  }
  if (!Number.isFinite(i.previous)) return { text: '', move: 0 };
  const before = observation(i, i.previous);
  if (before === observation(i, i.value)) return { text: 'No change', move: 0 };
  const move = sign(i.value - i.previous);
  const way = move > 0 ? 'Up' : 'Down';
  // A growth rate moves from one rate to another ("Up from +0.4%").
  if (!LEVELS.has(i.id)) return { text: `${way} from ${before}`, move };
  // A level moves by the difference of the two figures as shown, so the words add up on screen.
  const places = TWO_PLACES.has(i.id) ? 2 : 1;
  const points = Math.abs(Number(i.value.toFixed(places)) - Number(i.previous.toFixed(places))).toFixed(places);
  const { history } = i;
  const prior = history.length > 1 && history[history.length - 1].period === i.period ? history[history.length - 2].period : '';
  const overAMonth = i.id === 'bondYield10' && /^\d{4}-\d{2}$/.test(prior) && monthlyIndex(i.period) - monthlyIndex(prior) === 1;
  return { text: `${way} ${points} pts${overAMonth ? ' in a month' : ''}`, move };
}

/**
 * The line under a tile's figure: a named companion series (trimmed mean under inflation, population
 * under GDP per person), what the figure is, the quarter's own move, or the change since the reading before.
 */
export function secondLine(i: EconomyIndicator, indicators: EconomyIndicator[]): SecondLine {
  const words = companionWords(i, indicators);
  if (words) return { text: words, move: 0 };
  if (annual(i)) return quarterLine(i);
  if (i.id === 'realWages') return { text: 'After inflation', move: 0 };
  return moveLine(i);
}

/** A yearly growth rate's own quarter ("+0.4% in the quarter"). */
function quarterLine(i: EconomyIndicator): SecondLine {
  const shown = Number(i.value.toFixed(i.value !== 0 && Math.abs(i.value) < 0.1 ? 2 : 1));
  return { text: `${observation(i, i.value)} in the quarter`, move: sign(shown) };
}

/** The series named beside a figure (trimmed mean beside inflation), when it was fetched. */
export function companionOf(i: EconomyIndicator, indicators: EconomyIndicator[]) {
  const named = COMPANION[i.id];
  const other = named ? indicators.find(({ id }) => id === named.id) : undefined;
  return named && available(other) ? { label: named.label, indicator: other } : undefined;
}

/** The companion series in words ("Trimmed mean 3.6%"), or what the figure is ("Standard variable rate"); empty for the rest. */
export function companionWords(i: EconomyIndicator, indicators: EconomyIndicator[]) {
  const companion = companionOf(i, indicators);
  if (companion) {
    const other = companion.indicator;
    const period = i.period === other.period ? '' : ` (${when(other).replace('Year to ', '')})`;
    return `${companion.label} ${amount(other)}${period}`;
  }
  return NAMED[i.id] ?? '';
}

/**
 * The change beside an opened figure's number, as frame 3 draws it ("up from 4.7%"): the quarter's own move
 * for a yearly growth rate, else the change since the reading before, whatever the tile's second line shows.
 */
export function changeLine(i: EconomyIndicator): SecondLine {
  return annual(i) ? quarterLine(i) : moveLine(i);
}


function monthlyIndex(period: string) {
  const [year, month] = periodEndMonth(period).split('-').map(Number);
  return year * 12 + month;
}

/** The underlying history records quarter-on-quarter moves even for a tile
 * headlined by an annual comparison. Always name the series actually drawn. */
export function IndicatorChart({ indicator: i, tiny = false }: { indicator: EconomyIndicator; tiny?: boolean }) {
  // Frame 3 draws the chart at 3 years; a shorter history shows all of it.
  const [range, setRange] = useState('3');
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
        {/* Frame 3's credit, one sentence to a line. The render names the publication; Lyra holds its series key. */}
        <Sentences plain headline={`Lyra's chart from ${i.agency} data.`} lines={[`Source: ${i.agency}, ${i.seriesKey}, ${periodLabel(last.period)}.`]} />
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
