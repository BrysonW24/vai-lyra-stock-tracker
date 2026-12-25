'use client';

import { useState, type ReactNode } from 'react';
import { GroupLabel, HeadlineFigure, ListCard, PlainRow, SourceLine } from '@/components/ScreenKit';
import { LineChart } from '@/components/ScreenKitCards';
import { Segmented } from '@/components/ScreenKitForms';
import { formatSessionDay, formatSignedPercent } from '@/lib/format';
import type { ChartedSeries } from '@/lib/world/charted';

/** The periods the switch offers, in calendar days, where the recorded closes reach that far back. */
const RANGES = [
  { value: '1M', days: 31 },
  { value: '3M', days: 92 },
] as const;

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** A level as people read it: 6,845 for an index, 57.83 for a barrel. A commodity is in US dollars. */
function closeText(series: Pick<ChartedSeries, 'kind'>, close: number): string {
  const places = close >= 1000 ? 0 : 2;
  const level = close.toLocaleString('en-AU', { minimumFractionDigits: places, maximumFractionDigits: places });
  return series.kind === 'commodity' ? `US$${level}` : level;
}

/** The last close against the one before it. Null when there is no close before it to compare. */
function dayMove(series: ChartedSeries): number | null {
  const last = series.closes[series.closes.length - 1];
  const before = series.closes[series.closes.length - 2];
  if (last === undefined || before === undefined || !(before > 0)) return null;
  return ((last - before) / before) * 100;
}

const toneOf = (move: number | null) => (move === null || move === 0 ? 'flat' : move > 0 ? 'up' : 'down');

/** The chart that leads, as explore-charts.html draws its lead card: the figure, its line, the period switch. */
function LeadChart({ series }: { series: ChartedSeries }) {
  const [range, setRange] = useState('3M');
  const lastDay = series.days[series.days.length - 1]!;
  const span = daysBetween(series.days[0]!, lastDay);
  // Only the periods the record covers, and Max where it holds more than the longest of them.
  const covered = RANGES.filter(({ days }) => days <= span);
  const longest = covered.length ? covered[covered.length - 1]!.days : 0;
  const options = [...covered.map(({ value }) => ({ value: value as string, label: value as string })), ...(span > longest ? [{ value: 'max', label: 'Max' }] : [])];
  const chosen = options.some((option) => option.value === range) ? range : options[options.length - 1]?.value;
  const reach = RANGES.find(({ value }) => value === chosen)?.days;
  const from = reach === undefined ? 0 : series.days.findIndex((day) => daysBetween(day, lastDay) <= reach);
  const days = series.days.slice(Math.max(0, from));
  const closes = series.closes.slice(Math.max(0, from));
  const last = closes[closes.length - 1]!;
  const move = dayMove(series);

  return (
    <section className="terminal-panel rounded-panel p-[16px]" aria-label={series.name}>
      <HeadlineFigure
        label={series.name}
        value={closeText(series, last)}
        lines={move === null ? [] : [{ figure: formatSignedPercent(move), tone: toneOf(move), words: 'on the day' }]}
        note={`${series.kind === 'commodity' ? `Futures, US dollars${series.per ? ` per ${series.per}` : ''} · ` : ''}At the close ${formatSessionDay(lastDay)}`}
      />
      <LineChart
        height={120}
        tone="range"
        values={closes}
        label={`${series.name}, from ${closeText(series, closes[0]!)} on ${formatSessionDay(days[0])} to ${closeText(series, last)} on ${formatSessionDay(lastDay)}`}
      />
      {options.length > 1 && chosen ? (
        <div className="mt-[8px]">
          <Segmented label={`Period for ${series.name}`} value={chosen} onChange={setRange} options={options} />
        </div>
      ) : null}
    </section>
  );
}

/**
 * A tab of Charts drawn from Lyra's own record of each close, in explore-charts.html's order: one chart
 * leads, then a row for each of the others, leading with its close and the day's move. A row puts its chart
 * in the lead. Every line is recorded closes: nothing here is an example and nothing is filled in. `after`
 * sits under the charts, above the source line.
 */
export function StoredCharts({ series, more, after }: { series: ChartedSeries[]; more: string; after?: ReactNode }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const lead = series.find((one) => one.symbol === chosen) ?? series[0];
  if (!lead) return null;
  const rest = series.filter((one) => one !== lead);
  return (
    <div className="space-y-[12px]" data-testid="stored-charts">
      {/* Keyed by the series, so a newly chosen chart starts on its own default period. */}
      <LeadChart key={lead.symbol} series={lead} />
      {rest.length > 0 && (
        <>
          <GroupLabel>{more}</GroupLabel>
          <ListCard label={more}>
            {rest.map((one) => {
              const move = dayMove(one);
              const close = closeText(one, one.closes[one.closes.length - 1]!);
              return (
                <PlainRow
                  key={one.symbol}
                  tall
                  name={one.name}
                  second={`${one.per ? `Per ${one.per} · ` : ''}${formatSessionDay(one.days[one.days.length - 1])}`}
                  value={move === null ? close : `${close} ${formatSignedPercent(move)}`}
                  tone={toneOf(move)}
                  onClick={() => setChosen(one.symbol)}
                />
              );
            })}
          </ListCard>
        </>
      )}
      {after}
      <SourceLine words="Closes: Lyra's own record of each session" />
    </div>
  );
}
