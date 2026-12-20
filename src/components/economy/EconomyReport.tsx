'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, PieChart } from 'lucide-react';
import { DetailDrawer } from '@/components/DetailDrawer';
import { Action, GroupLabel, HeadlineFigure, IconTile, ListCard, Notice, SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { economySeriesById } from '@/lib/economy/series';
import { CHART_PACK_EDITION, CHART_PACK_PDF } from '@/lib/economy/chart-pack-map';
import { openLauncher } from '@/lib/launcher-events';
import {
  GROUPS, IndicatorChart, amount, available, companion, externalClass, labelOf,
  observation, packPlace, secondLine, shortPeriod, shownValue, when, type SecondLine,
} from './IndicatorCharts';
import { periodLabel } from '@/lib/economy/period';
import { dateWords, nextFigures } from '@/lib/economy/release-dates';
import { THRESHOLDS } from '@/lib/economy/read';
import type { EconomyIndicator, EconomyQuestion, EconomyRead, EconomyVerdict } from '@/lib/economy/types';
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

/** The figures behind a verdict, with the contributions to growth under their own line, as the question card had them. */
function RelatedFigures({ question }: { question: EconomyQuestion }) {
  const contributions = question.indicators.filter((i) => CONTRIBUTION_IDS.has(i.id));
  const main = question.indicators.filter((i) => !CONTRIBUTION_IDS.has(i.id));
  const quarter = contributions.find((i) => i.period)?.period;
  return (
    <>
      {main.length > 0 && <ul className="divide-y divide-line">{main.map((i) => <IndicatorRow key={i.id} indicator={i} />)}</ul>}
      {contributions.length > 0 && (
        <div className="mt-3">
          <p className="text-[12px] font-medium text-ink-2">
            Where the {quarter ? periodLabel(quarter) : 'latest quarter'}&apos;s growth came from
          </p>
          <p className="text-xs text-ink-3">
            <Sentences plain headline="Percentage points of that quarter's growth." lines={['Imports and stock changes are not listed.']} />
          </p>
          <ul className="mt-1 divide-y divide-line">{contributions.map((i) => <IndicatorRow key={i.id} indicator={i} />)}</ul>
        </div>
      )}
    </>
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-12-13" as "13 Dec". */
function dayMonth(iso: string) {
  const [, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[(month ?? 1) - 1]}`;
}

/** Why a tile has no figure. A fetched figure says when it was tried: a failed fetch is never cached, so it was this visit. */
function unavailableReason(i: EconomyIndicator, today?: string) {
  if (i.id === 'realWages') return 'No matching wages and prices.';
  return `${i.agency} figure did not load.${today ? ` Tried ${dayMonth(today)}.` : ''}`;
}

/** Green when the move is good for households and red when it is not, by the series' own flag; the render's .flat grey when neither. */
function toneOf(i: EconomyIndicator, line: SecondLine) {
  const favourable = economySeriesById(i.id)?.favourable;
  if (!favourable || !line.move) return 'text-ink-2';
  return (line.move > 0) === (favourable === 'up') ? 'text-positive' : 'text-negative';
}

/** explore-economy.html's .et: label, figure, the line under it, a 22px trend line, the period. */
const TILE = 'terminal-panel flex min-h-11 min-w-0 flex-col items-start gap-[1px] rounded-card px-[12px] pb-[8px] pt-[10px] text-left transition hover:border-blue/50';
const TILE_LABEL = 'w-full break-words text-small font-medium text-ink-3';

function EconomyTile({ indicator: i, indicators, open, decision, today }: {
  indicator: EconomyIndicator;
  indicators: EconomyIndicator[];
  open: () => void;
  decision: string | null;
  today?: string;
}) {
  const title = labelOf(i);
  if (!available(i)) {
    const reason = unavailableReason(i, today);
    return (
      <button type="button" aria-label={`${title} Not available. ${reason}`} aria-haspopup="dialog" onClick={open} className={TILE}>
        <span className={TILE_LABEL}>{title}</span>
        <span className="text-sub font-semibold text-ink-3">Not available</span>
        <span className="text-small text-ink-3">{reason}</span>
      </button>
    );
  }
  const line = secondLine(i, indicators);
  // The cash rate's last line is its next decision, as drawn, so the reading's month moves up beside its change.
  const decided = i.id === 'cashRate' && decision;
  const change = decided && line.text ? `${line.text}, ${when(i)}` : line.text;
  // The year is in the detail's Next figures line; the tile says the day, as drawn ("Next decision 9 Feb").
  const foot = decided ? `Next decision ${decision.replace(/ \d{4}$/, '')}` : when(i);
  // The tile quotes the dollar to two places, as drawn ("US$0.68"); its detail keeps the RBA's four.
  const figure = i.unit === 'usd' ? `US$${i.value.toFixed(2)}` : amount(i);
  return (
    <button type="button" aria-label={`${title} ${[figure, change, foot].filter(Boolean).join(', ')}`} aria-haspopup="dialog" onClick={open} className={TILE}>
      <span className={TILE_LABEL}>{title}</span>
      <span className="w-full break-words font-mono text-[22px] font-bold leading-[1.15] tracking-[-0.02em] tabular-nums text-ink">{figure}</span>
      {change ? <span className={`text-small font-semibold tabular-nums ${toneOf(i, line)}`}>{change}</span> : null}
      <span className="my-[2px] w-full"><IndicatorChart indicator={i} tiny /></span>
      <span className="text-small text-ink-3">{foot}</span>
    </button>
  );
}

/**
 * The finding's first sentence: read.ts's own closing words for the living-standards verdict
 * ("getting bigger, not better off per person"), shortened. Only said when output grew.
 */
const LEAD: Partial<Record<EconomyVerdict, { headline: string; kind: 'caution' | 'info' }>> = {
  'under-pressure': { headline: 'Bigger, not better off per person.', kind: 'caution' },
  mixed: { headline: 'Bigger, with thin gains per person.', kind: 'caution' },
  improving: { headline: 'Bigger, and better off per person.', kind: 'info' },
};

/** "grew 2.1%", "fell 0.3%", "was flat", at the precision the tile shows. */
function movedWords(v: number) {
  const places = v !== 0 && Math.abs(v) < 0.1 ? 2 : 1;
  const shown = Number(v.toFixed(places));
  return shown > 0 ? `grew ${Math.abs(v).toFixed(places)}%` : shown < 0 ? `fell ${Math.abs(v).toFixed(places)}%` : 'was flat';
}

function Finding({ indicators, living }: { indicators: EconomyIndicator[]; living: EconomyVerdict }) {
  const total = indicators.find((i) => i.id === 'gdp');
  const each = indicators.find((i) => i.id === 'gdpPerCapita');
  if (!available(total) || !available(each) || total.period !== each.period || when(total) !== when(each)) return null;
  const output = movedWords(shownValue(total));
  const lines = [`Output ${output}.`, `Per person it ${movedWords(shownValue(each))}.`];
  const lead = output.startsWith('grew') ? LEAD[living] : undefined;
  // The tiles below carry the same figures with their period; the finding names it too.
  return lead
    ? <Notice kind={lead.kind} headline={lead.headline} lines={lines} facts={[when(total)]} />
    : <Notice headline={lines[0]} lines={lines.slice(1)} facts={[when(total)]} />;
}

/** Number words for a count read at a glance ("Two figures"), digits past ten. */
const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

function PackCard({ today }: { today?: string }) {
  // The dated edition is from the reviewed pack map. Past its next due date the card keeps the evergreen links.
  const dated = !!today && today >= CHART_PACK_EDITION.released && today < CHART_PACK_EDITION.next;
  return (
    <section aria-label="RBA Chart Pack" className="terminal-panel grid gap-[8px] rounded-card p-[16px]">
      <div className="flex items-center gap-[12px]">
        <IconTile icon={PieChart} row />
        <div className="min-w-0 flex-1">
          <h2 className="text-body font-semibold text-ink">{dated ? "This month's Chart Pack" : 'RBA Chart Pack'}</h2>
          {dated ? <p className="text-small text-ink-3">RBA · released {dateWords(CHART_PACK_EDITION.released)} · {CHART_PACK_EDITION.charts} charts</p> : null}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-[8px]">
        <Action wide href="/economy/chart-pack">Read in Lyra</Action>
        <Action wide quiet href={CHART_PACK_PDF} external>Open the RBA PDF</Action>
      </div>
      {dated ? <p className="text-small text-ink-3">Next pack due {dateWords(CHART_PACK_EDITION.next)}.</p> : null}
    </section>
  );
}

/**
 * What moved, in plain sentences, as the render's digest. Each series is compared with its own
 * reading before: the data feed keeps no past packs, so it cannot compare pack with pack.
 */
function Digest({ indicators }: { indicators: EconomyIndicator[] }) {
  const readings = ['cashRate', 'cpi', 'gdp', 'unemployment', 'savingRatio', 'wages']
    .map((id) => indicators.find((i) => i.id === id))
    .filter(available)
    .filter((i) => Number.isFinite(i.previous) && i.history.length > 1);
  if (!readings.length) return null;
  return (
    <ListCard
      title="What changed since the last figures"
      foot={["Lyra's comparison of each figure with the reading before it.", "The RBA publishes charts only; these words are not the RBA's."]}
    >
      {readings.map((i) => {
        const prior = observation(i, i.previous);
        const latest = observation(i, i.value);
        const label = i.id === 'gdp' ? 'Quarterly GDP growth' : labelOf(i);
        const words = prior === latest
          ? `${label} held at ${latest}.`
          : `${label} ${i.value > i.previous ? 'rose' : 'fell'} to ${latest}, from ${prior}.`;
        return (
          <li key={i.id} className="border-b border-line py-[10px] last:border-b-0">
            <p className="text-[15px] text-ink">{words}</p>
            <p className="mt-[2px] text-small text-ink-3">{packPlace(i.id)?.chart ?? i.agency} · {shortPeriod(i)}</p>
          </li>
        );
      })}
    </ListCard>
  );
}

function TileDetail({ indicator: i, question, ask, today }: {
  indicator: EconomyIndicator;
  /** Absent for a context tile: it feeds no verdict, so there is no answer or related list to show. */
  question?: EconomyQuestion;
  ask: () => void;
  today?: string;
}) {
  const place = packPlace(i.id);
  const next = nextFigures(i.id, today);
  return (
    <>
      {available(i) ? <>
        <HeadlineFigure label={when(i)} value={amount(i)} note={companion(i, question?.indicators ?? [i])} />
        {i.id === 'cpi' && <p className="text-sub text-ink-2">The RBA aims for {THRESHOLDS.targetLow} to {THRESHOLDS.targetHigh}% inflation.</p>}
        <IndicatorChart indicator={i} />
      </> : (
        <div className="flex flex-col">
          <span className="text-body font-semibold text-ink-2">Not available</span>
          <span className="text-xs text-ink-3">{unavailableReason(i, today)}</span>
        </div>
      )}
      <div>
        <h3 className="text-sub font-semibold text-ink">What this measures</h3>
        <p className="mt-1 text-sub text-ink-2">{i.measures}</p>
        {next && <p className="mt-2 text-sub text-ink-2"><span className="font-semibold text-ink">Next figures</span> · {next.agency} · {next.date} <a className={externalClass} target="_blank" rel="noopener noreferrer" href={next.url}>{next.agency === 'RBA' ? 'RBA schedule' : 'ABS calendar'} <ArrowUpRight size={14} /></a></p>}
        {i.sourceUrl && <a className={externalClass} target="_blank" rel="noopener noreferrer" href={i.sourceUrl}>{i.agency} release <ArrowUpRight size={14} /></a>}
      </div>
      {question && <div className="space-y-2">
        <VerdictChip verdict={question.verdict} prefix={QUESTION_SHORT[question.id]} />
        <p className="text-sub leading-relaxed text-ink-2">{question.answer}</p>
        {question.wouldChange && (
          <p className="text-sub leading-relaxed text-ink-2"><span className="font-semibold text-ink">What would change this: </span>{question.wouldChange}</p>
        )}
        <p className="text-sub leading-relaxed text-ink-2"><span className="font-semibold text-ink">What this cannot tell you: </span>{question.cannotTell}</p>
        <details className="border-y border-line">
          <summary className="min-h-11 cursor-pointer py-3 text-sub font-semibold text-ink">Related figures</summary>
          <RelatedFigures question={question} />
        </details>
        <SourceList indicators={question.indicators} />
      </div>}
      {place && (
        <Action quiet wide href={`/economy/chart-pack?section=${place.slug}`}>
          In the Chart Pack · {place.drawn} {place.drawn === 1 ? 'chart' : 'charts'}
        </Action>
      )}
      <Action wide onClick={ask}>Ask Lyra</Action>
    </>
  );
}

/** The tile whose detail carries a verdict, for Simple mode's links to /economy#growth and the rest. */
function tileFor(questions: EconomyQuestion[], shown: ReadonlySet<string>, questionId: string) {
  const question = questions.find((q) => q.id === questionId);
  return question?.indicators.find((i) =>
    shown.has(i.id) && questions.find((q) => q.indicators.some((item) => item.id === i.id))?.id === question.id)?.id;
}

export function EconomyReport({ read, today }: { read: EconomyRead; today?: string }) {
  const [opened, setOpened] = useState<string | null>(null);
  const indicators = useMemo(() => [...read.questions.flatMap((q) => q.indicators), ...read.context], [read]);
  const groups = useMemo(() => GROUPS.map(({ title, ids }) => {
    const rows = ids.map((id) => indicators.find((i) => i.id === id)).filter((item) => item !== undefined);
    for (const [id, companionId] of [['cpi', 'cpiTrimmed'], ['gdpPerCapita', 'population']]) {
      if (!ids.includes(id) || rows.some((i) => i.id === id && available(i))) continue;
      const other = indicators.find((i) => i.id === companionId);
      if (available(other)) rows.push(other);
    }
    return { title, rows };
  }).filter((group) => group.rows.length > 0), [indicators]);
  const shown = useMemo(() => new Set(groups.flatMap((group) => group.rows.map((i) => i.id))), [groups]);
  const selected = indicators.find((i) => i.id === opened);
  const question = read.questions.find((q) => q.indicators.some((i) => i.id === opened));
  const decision = nextFigures('cashRate', today)?.date ?? null;
  const close = useCallback(() => {
    setOpened(null);
    // Closing forgets a #growth the page was opened with, so Back does not open it again.
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }, []);
  useEffect(() => {
    function reveal() {
      const id = tileFor(read.questions, shown, window.location.hash.slice(1));
      if (id) setOpened(id);
    }
    reveal();
    window.addEventListener('hashchange', reveal);
    return () => window.removeEventListener('hashchange', reveal);
  }, [read.questions, shown]);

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
    <div className="mx-auto min-w-0 max-w-[1200px] space-y-[12px] pb-24 xl:pb-6">
      <PageHeader title="Australia's economy" sub="Latest official figures · ABS and RBA" />
      <Finding indicators={indicators} living={read.livingStandards} />
      {read.missing.length > 0 && (
        <Notice
          headline={`${COUNT[read.missing.length] ?? read.missing.length} ${read.missing.length === 1 ? 'figure' : 'figures'} could not be fetched.`}
          lines={['Lyra shows nothing in their place.']}
          facts={[read.missing.join(', ')]}
        />
      )}
      {groups.map(({ title, rows }) => (
        // The render's groups sit 4px further from the tiles above them than its 12px gap.
        <section key={title} className="space-y-[12px] pt-[4px]">
          <GroupLabel>{title}</GroupLabel>
          <div className="grid grid-cols-2 gap-[8px] md:grid-cols-3 xl:grid-cols-6">
            {rows.map((i) => <EconomyTile key={i.id} indicator={i} indicators={indicators} decision={decision} today={today} open={() => setOpened(i.id)} />)}
          </div>
        </section>
      ))}
      <div className="grid min-w-0 gap-[12px] lg:grid-cols-2 lg:items-start">
        <PackCard today={today} />
        <Digest indicators={indicators} />
      </div>
      <SourceLine words="Figures: ABS and RBA, fetched by Lyra." href="/economy/how-to-read" />
      <DetailDrawer open={!!selected} onClose={close} title={selected ? labelOf(selected) : ''}>
        {selected ? <TileDetail indicator={selected} question={question} ask={() => { close(); openLauncher('chat'); }} today={today} /> : null}
      </DetailDrawer>
    </div>
  );
}
