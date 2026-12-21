'use client';

import { Briefcase, ChevronRight, Landmark, Percent, Users, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { amount, available, labelOf, monthlyIndex, observation, when } from '@/components/economy/figure-words';
import { GroupLabel, HeadlineFigure, ICON, ListCard, PlainRow, SourceLine } from '@/components/ScreenKit';
import { LineChart } from '@/components/ScreenKitCards';
import { Segmented } from '@/components/ScreenKitForms';
import { periodLabel } from '@/lib/economy/period';
import type { EconomyIndicator } from '@/lib/economy/types';

/** The charts of the Economy tab in explore-charts.html's order; the first one that could be read leads. */
const CHARTS: { id: string; icon: LucideIcon }[] = [
  { id: 'gdp', icon: Landmark },
  { id: 'gdpPerCapita', icon: Users },
  { id: 'unemployment', icon: Briefcase },
  { id: 'cpi', icon: Percent },
  { id: 'cashRate', icon: Landmark },
];

const RANGES = [1, 2, 5, 10].map((years) => ({ years, value: String(years), label: `${years}Y` }));

const shownCharts = (indicators: EconomyIndicator[]) =>
  CHARTS.flatMap(({ id, icon }) => {
    const indicator = indicators.find((i) => i.id === id);
    return available(indicator) ? [{ indicator, icon }] : [];
  });

/** False when no series of the tab could be read, so the tab says where the figures are instead. */
export function hasEconomyCharts(indicators: EconomyIndicator[] | undefined): indicators is EconomyIndicator[] {
  return Boolean(indicators && shownCharts(indicators).length);
}

/**
 * The lead chart, as drawn: the figure, its stored series and the period switch under it. The figure opens
 * its own page, which holds what the drawing leaves out: each reading, the series it came from and when the
 * next one is due. The line is the stored series, so where the figure is a year's growth and the series is
 * each quarter's, the note says so.
 */
function LeadChart({ indicator: i }: { indicator: EconomyIndicator }) {
  const [range, setRange] = useState('2');
  const history = (i.chartHistory ?? i.history).filter((point) => Number.isFinite(point.value));
  const last = history[history.length - 1];
  const months = history.length ? monthlyIndex(last.period) - monthlyIndex(history[0].period) : 0;
  // Only the periods the stored series covers, and Max where it holds more than the longest of them.
  const covered = RANGES.filter(({ years }) => years * 12 <= months);
  const longest = covered.length ? covered[covered.length - 1].years * 12 : 0;
  const options = [...covered.map(({ value, label }) => ({ value, label })), ...(months > longest ? [{ value: 'max', label: 'Max' }] : [])];
  const chosen = options.some((option) => option.value === range) ? range : options[options.length - 1]?.value;
  const shown = chosen === 'max' ? history : history.filter((point) => monthlyIndex(last.period) - monthlyIndex(point.period) <= Number(chosen) * 12);

  const yearly = when(i).startsWith('Year to');
  const quarters = i.unit === 'percentChange';
  const label = i.id !== 'gdp' ? labelOf(i) : yearly ? 'Growth over the year' : 'Growth in the quarter';
  const period = i.id === 'gdp' ? periodLabel(i.period) : when(i);
  const note = quarters && yearly && shown.length > 1 ? `${period} · line is each quarter’s growth` : period;

  return (
    <section className="terminal-panel rounded-panel p-[16px]" aria-label={label}>
      <Link href={`/economy/${i.id}`} className="flex items-center gap-[12px]">
        <span className="min-w-0 flex-1"><HeadlineFigure label={label} value={amount(i)} note={note} /></span>
        <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
      </Link>
      {shown.length > 1 ? (
        <LineChart
          height={120}
          values={shown.map((point) => point.value)}
          label={`${quarters ? 'Growth each quarter' : labelOf(i)}, from ${observation(i, shown[0].value)} in ${periodLabel(shown[0].period)} to ${observation(i, last.value)} in ${periodLabel(last.period)}`}
        />
      ) : (
        <p className="mt-[8px] text-sub text-ink-3">Not enough readings to draw a line.</p>
      )}
      {options.length > 1 && chosen ? (
        <div className="mt-[8px]">
          <Segmented label={`Period for ${labelOf(i)}`} value={chosen} onChange={setRange} options={options} />
        </div>
      ) : null}
    </section>
  );
}

/**
 * The Economy tab on Production and Solo, as explore-charts.html frame 1 draws it: one chart leads, then a
 * row for each of the others, opening that figure's page. Every line is a stored ABS or RBA series: nothing
 * here is an example.
 */
export function EconomyCharts({ indicators }: { indicators: EconomyIndicator[] }) {
  const [lead, ...rest] = shownCharts(indicators);
  if (!lead) return null;
  return (
    <div className="space-y-[12px]" data-testid="economy-charts">
      <LeadChart indicator={lead.indicator} />
      {rest.length > 0 && (
        <>
          <GroupLabel>More economy charts</GroupLabel>
          <ListCard label="More economy charts">
            {rest.map(({ indicator: i, icon }) => (
              <PlainRow key={i.id} icon={icon} group="research" name={labelOf(i)} second={`${amount(i)} · ${when(i)}`} href={`/economy/${i.id}`} chevron />
            ))}
          </ListCard>
        </>
      )}
      <SourceLine words="Figures: ABS and RBA" />
    </div>
  );
}
