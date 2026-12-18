'use client';

import { useCallback, useEffect, useState } from 'react';
import { DetailDrawer } from '@/components/DetailDrawer';
import { Action, GroupLabel, HeadlineFigure, Notice } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { economySeriesById } from '@/lib/economy/series';
import { openLauncher } from '@/lib/launcher-events';
import {
  ChartPack, GROUPS, IndicatorChart, PACK_HOME, PACK_PDF, amount, available,
  companion, externalClass, labelOf, matchingSection, observation, when,
} from './IndicatorCharts';
import Link from 'next/link';
import { ArrowUpRight, ChevronRight } from 'lucide-react';
import { periodLabel } from '@/lib/economy/period';
import { nextFigures } from '@/lib/economy/release-dates';
import { THRESHOLDS } from '@/lib/economy/read';
import type { EconomyIndicator, EconomyQuestion, EconomyRead } from '@/lib/economy/types';
import { VerdictChip } from '@/components/economy/VerdictChip';
import { QUESTION_SHORT, primaryFigure, secondaryFigure } from '@/components/economy/economy-format';

const CONTRIBUTION_IDS = new Set([
  'contribHousehold',
  'contribPrivateInvestment',
  'contribGovernment',
  'contribPublicInvestment',
  'contribExports',
]);

function IndicatorRow({ indicator }: { indicator: EconomyIndicator }) {
  const unavailable = indicator.provenance !== 'live';
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5">
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-[13px] font-medium text-ink-title">{indicator.label}</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-ink-3">{indicator.measures}</p>
      </div>
      {/* Phone: the figure wraps under the label, full width and left-aligned so it reads
          straight down. Wider: it sits beside the label, right-aligned like a ledger. */}
      <div className="w-full sm:w-auto sm:shrink-0 sm:text-right">
        <p className={`font-mono text-[13px] font-semibold ${unavailable ? 'text-ink-dim' : 'text-ink-title'}`}>
          {primaryFigure(indicator)}
        </p>
        <p className="mt-0.5 text-xs text-ink-3">{secondaryFigure(indicator)}</p>
      </div>
    </li>
  );
}

export function SourceList({ indicators }: { indicators: EconomyIndicator[] }) {
  return (
    <details className="group mt-3 rounded-cell border border-line bg-well/40 px-3 py-2">
      <summary className="min-h-11 cursor-pointer select-none text-[12px] font-medium text-ink-3 transition hover:text-ink-2 max-md:py-3.5">
        Where these numbers come from
      </summary>
      <ul className="mt-2 space-y-1.5 max-md:space-y-0">
        {indicators.map((i) => (
          <li key={i.id} className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-ink-3">
            <span className="min-w-0">
              <span className="text-ink-2">{i.label}</span>
              {' - '}
              <span className="break-all font-mono">{i.seriesKey}</span>
              {i.period && <span>{` - ${periodLabel(i.period)}`}</span>}
              {i.annualSpan && <span>{` (yearly change ${i.annualSpan})`}</span>}
            </span>
            {i.sourceUrl && (
              <a
                href={i.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-0.5 text-ink-2 underline-offset-2 hover:text-accent hover:underline min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11"
              >
                {i.agency} release <ArrowUpRight size={11} />
              </a>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

function QuestionCard({ question }: { question: EconomyQuestion }) {
  const contributions = question.indicators.filter((i) => CONTRIBUTION_IDS.has(i.id));
  const main = question.indicators.filter((i) => !CONTRIBUTION_IDS.has(i.id));
  const quarter = contributions.find((i) => i.period)?.period;
  return (
    <details id={question.id} className="terminal-panel scroll-mt-24 overflow-hidden rounded-panel">
      <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <span className="text-[15px] font-semibold text-ink-title">{question.question}</span>
        <VerdictChip verdict={question.verdict} />
      </summary>
      <div className="px-4 py-3">
        <p className="text-[14px] leading-relaxed text-ink-2">{question.answer}</p>

        {main.length > 0 && (
          <ul className="mt-2 divide-y divide-line border-t border-line">
            {main.map((i) => (
              <IndicatorRow key={i.id} indicator={i} />
            ))}
          </ul>
        )}

        {contributions.length > 0 && (
          <div className="mt-3">
            <p className="text-[12px] font-medium text-ink-2">
              Where the {quarter ? periodLabel(quarter) : 'latest quarter'}&apos;s growth came from
            </p>
            <p className="text-xs text-ink-3">Percentage points of that quarter&apos;s growth. Imports and stock changes are not listed.</p>
            <ul className="mt-1 divide-y divide-line">
              {contributions.map((i) => (
                <IndicatorRow key={i.id} indicator={i} />
              ))}
            </ul>
          </div>
        )}

        {question.wouldChange && (
          <p className="mt-3 text-[12px] leading-relaxed text-ink-2">
            <span className="font-medium text-ink-title">What would change this: </span>
            {question.wouldChange}
          </p>
        )}
        <p className="mt-2 text-[12px] leading-relaxed text-ink-3">
          <span className="font-medium text-ink-2">What this cannot tell you: </span>
          {question.cannotTell}
        </p>
        <SourceList indicators={question.indicators} />
      </div>
    </details>
  );
}


function Explanations() {
  return (
    <>
      <details className="terminal-panel overflow-hidden rounded-panel">
        <summary className="min-h-11 cursor-pointer px-4 py-3 text-sub font-semibold text-ink-title">How to read these numbers</summary>
        <div className="space-y-3 px-4 py-3 text-[13px] leading-relaxed text-ink-2">
          <p>
            <span className="font-medium text-ink-title">Bigger is not the same as better off. </span>
            GDP measures everything the country produces. It can grow just because there are more people. Output per person
            is the share each of us gets, and real income per person is closer still to what we can actually afford.
          </p>
          <p>
            <span className="font-medium text-ink-title">More output is not the same as more productive. </span>
            Productivity is output per hour worked. Output can rise because more hours are worked while each hour produces
            no more than before. Over time, productivity is what lets wages rise without prices rising with them.
          </p>
          <p>
            <span className="font-medium text-ink-title">Falling inflation still means rising prices. </span>
            Inflation easing from 4% to 3% means prices are still going up - just more slowly. Real wages compare pay rises
            with price rises over the same year.
          </p>
          <p>
            <span className="font-medium text-ink-title">Government spending is not good or bad on its own. </span>
            Lyra shows how much public and private demand added to growth. It cannot show whether the spending was worthwhile,
            how it was paid for, or whether it pushed private activity out.
          </p>
        </div>
      </details>

      <details className="terminal-panel group overflow-hidden rounded-panel">
        <summary className="min-h-11 cursor-pointer select-none px-4 py-3 text-[13px] font-medium text-ink-2 hover:text-ink-title max-md:py-3.5">
          The rules Lyra reads by
        </summary>
        <div className="space-y-1.5 border-t border-line px-4 py-3 text-[12px] leading-relaxed text-ink-3">
          <p>Each verdict comes from fixed rules over the published figures. The same figures always give the same read.</p>
          <ul className="list-disc space-y-1 pl-4">
            <li>
              Growth reads healthy at {THRESHOLDS.gdpAnnualSolid}% or more a year in total and {THRESHOLDS.perPersonAnnualSolid}% or
              more per person, and under pressure if either total output or output per person shrinks.
            </li>
            <li>
              Living standards weigh real income per person, real wages and output per hour. Real wages within{' '}
              {THRESHOLDS.realWageFlatBand} points of zero count as flat. Output per hour counts as a gain at{' '}
              {THRESHOLDS.productivitySolid}% a year or more, and as a loss below zero.
            </li>
            <li>
              Jobs read weak at {THRESHOLDS.unemploymentWeak}% unemployment, or when the three-month average climbs{' '}
              {THRESHOLDS.unemploymentRiseWarning} points above the recent low, and healthy below{' '}
              {THRESHOLDS.unemploymentHealthy}% when it is not rising.
            </li>
            <li>
              Inflation is judged on the trimmed mean against the RBA&apos;s {THRESHOLDS.targetLow}-{THRESHOLDS.targetHigh}% target
              band.
            </li>
          </ul>
          <p>
            Figures are fetched from the ABS Data API and the RBA&apos;s statistical tables and refreshed every few hours.
            Research context, not financial advice. Lyra does not forecast the economy or RBA decisions.
          </p>
        </div>
      </details>
    </>
  );
}

// Colour the comparison, never the headline or a different series in its place.
function comparisonTone(i: EconomyIndicator) {
  const favourable = economySeriesById(i.id)?.favourable;
  if (!favourable || i.id === 'cpi' || i.id === 'gdpPerCapita') return 'text-ink-2';
  const change = Number.isFinite(i.annual) && i.annualSpan.endsWith(i.period)
    ? Math.sign(i.value) : i.direction === 'up' ? 1 : i.direction === 'down' ? -1 : 0;
  if (!change) return 'text-ink-2';
  return (change > 0) === (favourable === 'up') ? 'text-positive' : 'text-negative-soft';
}

function EconomyTile({ indicator: i, indicators, open, decision }: {
  indicator: EconomyIndicator;
  indicators: EconomyIndicator[];
  open: () => void;
  decision: string | null;
}) {
  const line = companion(i, indicators);
  const summary = available(i) ? [amount(i), line, when(i)].filter(Boolean).join(', ') : 'Not available';
  const title = labelOf(i);
  return (
    <button type="button" aria-label={`${title} ${summary}`} aria-haspopup="dialog" onClick={open}
      className="terminal-panel flex min-h-11 min-w-0 flex-col items-start rounded-card px-[12px] py-[10px] text-left transition hover:border-blue/50">
      <span className="w-full break-words text-sub font-semibold text-ink">{labelOf(i)}</span>
      {available(i) ? <>
        <span className="mt-1 w-full break-words font-mono text-[23px] font-semibold leading-tight tracking-tight text-ink">{amount(i)}</span>
        {line && <span className={`mt-1 text-xs tabular-nums ${comparisonTone(i)}`}>{line}</span>}
        <span className="mt-auto w-full pt-[6px]"><IndicatorChart indicator={i} tiny /></span>
        <span className="mt-1 text-xs text-ink-3">{when(i)}</span>
        {i.id === 'cashRate' && decision && <span className="mt-1 text-xs text-ink-2">Next decision {decision}</span>}
      </> : <Unavailable indicator={i} />}
    </button>
  );
}

function Unavailable({ indicator }: { indicator: EconomyIndicator }) {
  return <>
    <span className="mt-1 text-body font-semibold text-ink-2">Not available</span>
    <span className="mt-1 text-xs text-ink-3">
      {indicator.id === 'realWages' ? 'No matching wages and prices.' : `${indicator.agency} figure did not load.`}
    </span>
  </>;
}

function Finding({ indicators }: { indicators: EconomyIndicator[] }) {
  const total = indicators.find((i) => i.id === 'gdp');
  const each = indicators.find((i) => i.id === 'gdpPerCapita');
  if (!available(total) || !available(each) || total.period !== each.period || when(total) !== when(each)) return null;
  return (
    <p className="rounded-card bg-blue/10 px-[14px] py-[12px] text-sub text-ink">
      <strong>{when(total)}</strong> · Output {amount(total)} overall and {amount(each)} per person.
    </p>
  );
}

function PackCard({ indicators, open, dated }: { indicators: EconomyIndicator[]; open: () => void; dated: boolean }) {
  // Compare successive observations only. The data feed has no archived pack snapshots.
  const readings = ['cashRate', 'cpi', 'gdp', 'unemployment', 'savingRatio', 'wages']
    .map((id) => indicators.find((i) => i.id === id))
    .filter(available)
    .filter((i) => Number.isFinite(i.previous) && i.history.length > 1);
  return (
    <section className="terminal-panel rounded-card p-[16px]">
      <h2 className="text-body font-semibold text-ink">RBA Chart Pack</h2>
      {dated && <p className="mt-1 text-sub text-ink-2">Released 9 Dec 2026 · 110 charts</p>}
      <div className="my-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <Action quiet onClick={open}>Read in Lyra</Action>
        <Link href="/economy/chart-pack" className={externalClass}>All sections <ChevronRight size={14} /></Link>
        <a href={PACK_PDF} className={externalClass} target="_blank" rel="noopener noreferrer">Open the RBA PDF <ArrowUpRight size={14} /></a>
      </div>
      {dated && <p className="text-xs text-ink-3">Next pack due 10 Feb 2027.</p>}
      {readings.length > 0 && <>
        <h3 className="mt-4 text-body font-semibold text-ink">Changes since the previous reading</h3>
        <ul className="divide-y divide-line">
          {readings.map((i) => {
            const prior = observation(i, i.previous);
            const latest = observation(i, i.value);
            const label = i.id === 'gdp' ? 'Quarterly GDP growth' : labelOf(i);
            return <li key={i.id} className="py-[10px]">
              <p className="text-sub text-ink">{label} {prior === latest ? `held at ${latest}` : `moved from ${prior} to ${latest}`}.</p>
              <p className="mt-0.5 text-xs text-ink-3">{i.agency} · {periodLabel(i.history[i.history.length - 2].period)} to {periodLabel(i.period)}</p>
            </li>;
          })}
        </ul>
        <p className="text-xs text-ink-3">Lyra compares each series with its previous reading.<br />The RBA publishes charts only.</p>
      </>}
    </section>
  );
}

function TileDetail({ indicator: i, question, openPack, ask, today }: {
  indicator: EconomyIndicator;
  /** Absent for a context tile: it feeds no verdict, so there is no answer or related list to show. */
  question?: EconomyQuestion;
  openPack: (section: string) => void;
  ask: () => void;
  today?: string;
}) {
  const match = matchingSection(i.id);
  const next = nextFigures(i.id, today);
  return (
    <>
      {available(i) ? <>
        <HeadlineFigure label={when(i)} value={amount(i)} note={companion(i, question?.indicators ?? [i])} />
        {i.id === 'cpi' && <p className="text-sub text-ink-2">The RBA aims for {THRESHOLDS.targetLow} to {THRESHOLDS.targetHigh}% inflation.</p>}
        <IndicatorChart indicator={i} />
      </> : <div className="flex flex-col"><Unavailable indicator={i} /></div>}
      <div>
        <h3 className="text-sub font-semibold text-ink">What this measures</h3>
        <p className="mt-1 text-sub text-ink-2">{i.measures}</p>
        {next && <p className="mt-2 text-sub text-ink-2"><span className="font-semibold text-ink">Next figures</span> · {next.agency} · {next.date} <a className={externalClass} target="_blank" rel="noopener noreferrer" href={next.url}>{next.agency === 'RBA' ? 'RBA schedule' : 'ABS calendar'} <ArrowUpRight size={14} /></a></p>}
        {i.sourceUrl && <a className={externalClass} target="_blank" rel="noopener noreferrer" href={i.sourceUrl}>{i.agency} release <ArrowUpRight size={14} /></a>}
      </div>
      {question && <div className="space-y-2">
        <VerdictChip verdict={question.verdict} prefix={QUESTION_SHORT[question.id]} />
        <p className="text-sub leading-relaxed text-ink-2">{question.answer}</p>
        <details className="border-y border-line">
          <summary className="min-h-11 cursor-pointer py-3 text-sub font-semibold text-ink">Related figures</summary>
          <ul className="divide-y divide-line">{question.indicators.map((item) => <IndicatorRow key={item.id} indicator={item} />)}</ul>
        </details>
        <SourceList indicators={question.indicators} />
      </div>}
      {match && <Action quiet wide onClick={() => openPack(match)}>In the Chart Pack · {match}</Action>}
      <Action wide onClick={ask}>Ask Lyra</Action>
    </>
  );
}

function showQuestion(id: string) {
  const details = document.getElementById(id);
  if (details instanceof HTMLDetailsElement) details.open = true;
}

export function EconomyReport({ read, today }: { read: EconomyRead; today?: string }) {
  const [opened, setOpened] = useState<string | null>(null);
  const [pack, setPack] = useState<string | null>(null);
  const close = useCallback(() => { setOpened(null); setPack(null); }, []);
  const indicators = [...read.questions.flatMap((q) => q.indicators), ...read.context];
  const selected = indicators.find((i) => i.id === opened);
  const question = read.questions.find((q) => q.indicators.some((i) => i.id === opened));
  // The dated edition and meeting are from the reviewed December 2026 RBA calendar.
  // Keep the evergreen PDF and source links after that edition expires.
  const dated = !!today && today >= '2026-12-09' && today < '2027-02-10';
  const decision = nextFigures('cashRate', today)?.date ?? null;
  useEffect(() => {
    function reveal() {
      const section = read.questions.find((q) => `#${q.id}` === window.location.hash);
      if (section) showQuestion(section.id);
    }
    reveal();
    window.addEventListener('hashchange', reveal);
    return () => window.removeEventListener('hashchange', reveal);
  }, [read.questions]);

  if (read.empty) {
    return <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title="Australia's economy" />
      <Notice kind="trouble" headline="No official figures available" lines={['Lyra could not reach the ABS or RBA.']} />
      <Action onClick={() => window.location.reload()}>Try again</Action>
      <div className="flex flex-wrap gap-x-4">
        <a className={externalClass} href="https://www.abs.gov.au/statistics/economy" target="_blank" rel="noopener noreferrer">ABS economy statistics</a>
        <a className={externalClass} href="https://www.rba.gov.au/statistics/" target="_blank" rel="noopener noreferrer">RBA statistics</a>
      </div>
    </div>;
  }

  return (
    <div className="mx-auto min-w-0 max-w-[1200px] space-y-4 pb-24 xl:pb-6">
      <PageHeader title="Australia's economy" sub="Latest official figures · ABS and RBA" />
      <Finding indicators={indicators} />
      {read.missing.length > 0 && <Notice headline="Some figures could not be fetched" lines={[read.missing.join(', ')]} />}
      {GROUPS.map(({ title, ids }) => {
        const rows = ids.map((id) => indicators.find((i) => i.id === id)).filter((item) => item !== undefined);
        for (const [id, companionId] of [['cpi', 'cpiTrimmed'], ['gdpPerCapita', 'population']]) {
          if (!ids.includes(id) || rows.some((i) => i.id === id && available(i))) continue;
          const other = indicators.find((i) => i.id === companionId);
          if (available(other)) rows.push(other);
        }
        return rows.length ? (
          <section key={title} className="space-y-2">
            <GroupLabel>{title}</GroupLabel>
            <div className="grid grid-cols-2 gap-[8px] md:grid-cols-3 xl:grid-cols-6">
              {rows.map((i) => <EconomyTile key={i.id} indicator={i} indicators={indicators} decision={decision} open={() => setOpened(i.id)} />)}
            </div>
          </section>
        ) : null;
      })}
      <div className="grid min-w-0 gap-4 lg:grid-cols-2 lg:items-start">
        <PackCard indicators={indicators} dated={dated} open={() => setPack('')} />
        <section className="min-w-0 space-y-3">
          <GroupLabel>What these figures mean</GroupLabel>
          <p className="text-sub leading-relaxed text-ink-2">{read.headline}</p>
          <div className="flex flex-wrap gap-x-2">
            {read.questions.map((q) => (
              <a key={q.id} href={`#${q.id}`} onClick={() => showQuestion(q.id)} className="inline-flex min-h-11 items-center">
                <VerdictChip verdict={q.verdict} prefix={QUESTION_SHORT[q.id] ?? q.id} />
              </a>
            ))}
          </div>
          {read.questions.map((q) => <QuestionCard key={q.id} question={q} />)}
          <Explanations />
        </section>
      </div>
      <DetailDrawer open={pack !== null || !!selected} onClose={close} title={pack !== null ? 'RBA Chart Pack' : selected ? labelOf(selected) : ''}>
        {pack !== null ? <>
          {selected && <Action quiet onClick={() => setPack(null)}>Back to {labelOf(selected)}</Action>}
          <a href={PACK_HOME} className={externalClass} target="_blank" rel="noopener noreferrer">RBA Chart Pack site <ArrowUpRight size={14} /></a>
          <ChartPack indicators={indicators} initial={pack} />
        </> : selected ? <TileDetail indicator={selected} question={question} openPack={setPack} ask={() => { close(); openLauncher('chat'); }} today={today} /> : null}
      </DetailDrawer>
    </div>
  );
}
