'use client';

import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { GroupLabel } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { IndicatorChart, externalClass } from '@/components/economy/IndicatorCharts';
import { Sentences } from '@/components/Sentences';
import { keptWords } from '@/components/economy/economy-format';
import { amount, labelOf, readable, when } from '@/components/economy/figure-words';
import {
  CHART_PACK, CHART_PACK_DATA_NOTES, CHART_PACK_EDITION, CHART_PACK_HOME, CHART_PACK_PDF,
  type PackChart, type PackSection,
} from '@/lib/economy/chart-pack-map';
import type { EconomyIndicator, EconomyRead } from '@/lib/economy/types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function dateWords(iso: string) {
  const [year, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[(month ?? 1) - 1]} ${year}`;
}

const isDrawn = (chart: PackChart) => chart.drawn.length > 0;
const drawnIn = (section: PackSection) => section.charts.filter(isDrawn).length;

/** Totals for the whole pack, counted from the map so the page can never claim more than it draws. */
export function packTotals() {
  const charts = CHART_PACK.flatMap((s) => s.charts);
  const drawn = charts.filter(isDrawn);
  return { total: charts.length, drawn: drawn.length, part: drawn.filter((c) => c.part).length };
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function Credit({ chart }: { chart: PackChart }) {
  // The chart's own caption already names the agency, the series and the period.
  return <p className="break-words text-xs text-ink-3">RBA Chart Pack: {chart.title}<br />Lyra&rsquo;s own drawing, not the RBA&rsquo;s.</p>;
}

/** Under a figure that could not be refreshed: when it was read. Nothing under one read just now. */
function KeptLine({ indicator }: { indicator: EconomyIndicator }) {
  const [headline, ...lines] = keptWords(indicator);
  return headline ? <p className="text-xs text-ink-3"><Sentences plain headline={headline} lines={lines} /></p> : null;
}

function DrawnChart({ chart, indicators }: { chart: PackChart; indicators: EconomyIndicator[] }) {
  return (
    <li className="terminal-panel space-y-3 rounded-card p-[14px]">
      <h3 className="text-body font-semibold text-ink">{chart.title}</h3>
      <p className="text-sub text-ink-2">{chart.shows}</p>
      {chart.note && <p className="text-xs text-ink-2">{chart.note}</p>}
      {chart.part && <p className="text-xs text-ink-3">The RBA&rsquo;s chart has more lines than Lyra holds.<br />Lyra draws the ones below.</p>}
      {chart.drawn.map((id) => {
        const indicator = indicators.find((i) => i.id === id);
        const agency = indicator?.agency ?? 'The';
        if (!indicator || !readable(indicator)) {
          return (
            <div key={id}>
              <p className="text-sub font-semibold text-ink-2">Not available</p>
              <p className="text-xs text-ink-3">{agency} figure did not load just now.</p>
            </div>
          );
        }
        return (
          <div key={id} className="space-y-2 border-t border-line pt-3">
            <p className="text-sub text-ink">
              <span className="font-semibold">{labelOf(indicator)}</span> · <span className="font-mono">{amount(indicator)}</span> · {when(indicator)}
            </p>
            <KeptLine indicator={indicator} />
            <IndicatorChart indicator={indicator} />
            <Credit chart={chart} />
          </div>
        );
      })}
    </li>
  );
}

function NotDrawn({ charts }: { charts: PackChart[] }) {
  if (!charts.length) return null;
  return (
    <section className="space-y-2">
      <GroupLabel>{`${plural(charts.length, 'chart')} Lyra does not draw`}</GroupLabel>
      <ul className="terminal-panel divide-y divide-line rounded-card px-[14px]">
        {charts.map((chart) => (
          <li key={chart.title} className="py-[10px]">
            <p className="text-sub font-semibold text-ink">{chart.title}</p>
            <p className="text-xs text-ink-3">
              {chart.private
                ? `Built on private or paid data (${chart.cited}).`
                : <>Not drawn yet.<br />{`It uses free official figures (${chart.cited}).`}</>}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SectionPage({ section, indicators }: { section: PackSection; indicators: EconomyIndicator[] }) {
  const drawn = section.charts.filter(isDrawn);
  const rest = section.charts.filter((c) => !isDrawn(c));
  return (
    <div className="mx-auto min-w-0 max-w-[1200px] space-y-4 pb-24 xl:pb-6">
      <PageHeader title={section.title} sub={`${drawn.length} of ${plural(section.charts.length, 'chart')} drawn by Lyra`} backHref="/economy/chart-pack" />
      {drawn.length > 0
        ? <ul className="grid min-w-0 gap-3 md:grid-cols-2">{drawn.map((chart) => <DrawnChart key={chart.title} chart={chart} indicators={indicators} />)}</ul>
        : <p className="text-sub text-ink-2">Lyra draws none of this section&rsquo;s charts yet.</p>}
      <NotDrawn charts={rest} />
      <a className={externalClass} target="_blank" rel="noopener noreferrer" href={CHART_PACK_HOME}>
        See the section at the RBA <ArrowUpRight size={14} />
      </a>
    </div>
  );
}

export function ChartPackView({ read, today, section }: { read: EconomyRead; today?: string; section?: string }) {
  const indicators = [...read.questions.flatMap((q) => q.indicators), ...read.context];
  const opened = CHART_PACK.find((s) => s.slug === section);
  if (opened) return <SectionPage section={opened} indicators={indicators} />;

  const { total, drawn, part } = packTotals();
  const upcoming = !today || today < CHART_PACK_EDITION.next;
  return (
    <div className="mx-auto min-w-0 max-w-[1200px] space-y-4 pb-24 xl:pb-6">
      <PageHeader title="RBA Chart Pack" sub={`RBA · released ${dateWords(CHART_PACK_EDITION.released)} · data to ${dateWords(CHART_PACK_EDITION.dataTo)}`} backHref="/economy" />
      <div className="grid grid-cols-2 gap-3">
        <div className="terminal-panel rounded-card p-[14px]">
          <p className="text-sub text-ink-2">Drawn by Lyra</p>
          <p className="font-mono text-[23px] font-semibold text-ink">{drawn}</p>
          <p className="text-xs text-ink-3">of {total} charts{part ? `, ${part} in part` : ''}</p>
        </div>
        <div className="terminal-panel rounded-card p-[14px]">
          <p className="text-sub text-ink-2">{upcoming ? 'Next pack' : 'A newer pack'}</p>
          <p className="font-mono text-[23px] font-semibold text-ink">{upcoming ? dateWords(CHART_PACK_EDITION.next) : 'is due'}</p>
          <p className="text-xs text-ink-3">{upcoming ? 'Eight packs a year' : 'Open the RBA for it'}</p>
        </div>
      </div>
      <p className="text-sub text-ink-2">
        Lyra redraws a chart only from ABS and RBA figures it already reads, with the source under it.<br />
        Each section says how many it does not draw, and why.
      </p>
      <ul className="terminal-panel divide-y divide-line rounded-card px-[14px]">
        {CHART_PACK.map((s) => (
          <li key={s.slug}>
            <Link href={`/economy/chart-pack?section=${s.slug}`} className="flex min-h-11 items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block text-body font-semibold text-ink">{s.title}</span>
                <span className="block text-xs text-ink-3">{plural(s.charts.length, 'chart')}</span>
              </span>
              <span className="shrink-0 text-sub text-ink-2">
                {drawnIn(s) === 0 ? 'None drawn' : drawnIn(s) === s.charts.length ? `All ${s.charts.length}` : `${drawnIn(s)} of ${s.charts.length}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-x-4">
        <a className={externalClass} target="_blank" rel="noopener noreferrer" href={CHART_PACK_PDF}>Open the RBA PDF <ArrowUpRight size={14} /></a>
        <a className={externalClass} target="_blank" rel="noopener noreferrer" href={CHART_PACK_DATA_NOTES}>Where the RBA says each chart&rsquo;s data is <ArrowUpRight size={14} /></a>
      </div>
      <p className="text-xs text-ink-3">The RBA publishes charts only.<br />These are Lyra&rsquo;s own drawings, not the RBA&rsquo;s, and imply no endorsement by it.</p>
    </div>
  );
}
