'use client';

import { LoadingBar } from '@/components/LoadingBars';
import { Sentences } from '@/components/Sentences';
import { TryAgain } from '@/components/TryAgain';
import { IndicatorChart } from '@/components/economy/IndicatorCharts';
import { keptWords } from '@/components/economy/economy-format';
import { amount, labelOf, readable, when } from '@/components/economy/figure-words';
import { figuresOf, isDrawn } from '@/lib/economy/chart-pack-figures';
import type { PackChart, PackSection } from '@/lib/economy/chart-pack-map';
import type { EconomyIndicator, EconomyRead } from '@/lib/economy/types';

function Credit({ chart }: { chart: PackChart }) {
  // The chart's own caption already names the agency, the series and the period.
  return <p className="break-words text-xs text-ink-3">RBA Chart Pack: {chart.title}<br />Lyra&rsquo;s own drawing, not the RBA&rsquo;s.</p>;
}

/**
 * Under a figure that could not be refreshed: when it was read. Nothing under one read just now. While the
 * agency is still being asked it says only the day, since nothing has failed yet.
 */
function KeptLine({ indicator, reading }: { indicator: EconomyIndicator; reading: boolean }) {
  const words = keptWords(indicator);
  const [headline, ...lines] = reading ? words.slice(1) : words;
  return headline ? <p className="text-xs text-ink-3"><Sentences plain headline={headline} lines={lines} /></p> : null;
}

/** Where one figure and its chart will be: the line above the chart, then the chart. */
function FigureBars({ chart }: { chart: PackChart }) {
  return (
    <div className="space-y-2 border-t border-line pt-3">
      <LoadingBar className="h-4 w-[190px]" />
      <LoadingBar className="h-[150px] w-full" />
      <Credit chart={chart} />
    </div>
  );
}

function DrawnChart({ chart, indicators, reading }: { chart: PackChart; indicators: EconomyIndicator[]; reading: boolean }) {
  return (
    <li className="terminal-panel space-y-3 rounded-card p-[14px]">
      <h3 className="text-body font-semibold text-ink">{chart.title}</h3>
      <p className="text-sub text-ink-2">{chart.shows}</p>
      {chart.note && <p className="text-xs text-ink-2">{chart.note}</p>}
      {chart.part && <p className="text-xs text-ink-3">The RBA&rsquo;s chart has more lines than Lyra holds.<br />Lyra draws the ones below.</p>}
      {chart.drawn.map((id) => {
        const indicator = indicators.find((i) => i.id === id);
        const agency = indicator?.agency ?? 'source';
        if (!indicator || !readable(indicator)) {
          if (reading) return <FigureBars key={id} chart={chart} />;
          return (
            <div key={id}>
              <p className="text-sub font-semibold text-ink-2">Not available</p>
              <p className="text-xs text-ink-3">The {agency} did not answer just now.</p>
            </div>
          );
        }
        return (
          <div key={id} className="space-y-2 border-t border-line pt-3">
            <p className="text-sub text-ink">
              <span className="font-semibold">{labelOf(indicator)}</span> · <span className="font-mono">{amount(indicator)}</span> · {when(indicator)}
            </p>
            <KeptLine indicator={indicator} reading={reading} />
            <IndicatorChart indicator={indicator} />
            <Credit chart={chart} />
          </div>
        );
      })}
    </li>
  );
}

/**
 * One section's charts. `reading` while the ABS and the RBA are still being asked: a figure held already shows
 * with its day, and one that is not is grey bars. Once they have been asked, a figure with no last good copy
 * says its agency did not answer, over one Try again.
 */
export function SectionCharts({ section, read, reading = false }: { section: PackSection; read?: EconomyRead; reading?: boolean }) {
  const indicators = read ? figuresOf(read) : [];
  const missing = !reading && section.charts.some((chart) => chart.drawn.some((id) => !readable(indicators.find((i) => i.id === id))));
  return (
    <div className="space-y-4" aria-busy={reading || undefined}>
      {reading && <p role="status" className="text-sub text-ink-2">Reading the latest ABS and RBA figures</p>}
      <ul className="grid min-w-0 gap-3 md:grid-cols-2">
        {section.charts.filter(isDrawn).map((chart) => <DrawnChart key={chart.title} chart={chart} indicators={indicators} reading={reading} />)}
      </ul>
      {missing && <TryAgain />}
    </div>
  );
}
