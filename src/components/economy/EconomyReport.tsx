'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type MouseEvent } from 'react';
import { ArrowUpRight, ChevronRight, PieChart, Sparkles } from 'lucide-react';
import { DetailDrawer } from '@/components/DetailDrawer';
import { Action, GroupLabel, HeadlineFigure, IconTile, ListCard, Notice, PlainRow, SourceLine, kitLabelClass } from '@/components/ScreenKit';
import { OpeningRow, PageHeader } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { economySeriesById } from '@/lib/economy/series';
import { CHART_PACK_EDITION, CHART_PACK_PDF } from '@/lib/economy/chart-pack-map';
import { openLauncher, type CardAsk } from '@/lib/launcher-events';
import { GROUPS, IndicatorChart, externalClass, packPlace } from './IndicatorCharts';
import {
  RBA_AIM, available, changeLine, companionMissing, companionOf, companionWords, drawnAmount, drawnObservation, labelOf, observation, readable, secondLine,
  shortPeriod, shownValue, when, type SecondLine,
} from './figure-words';
import { gapPeriod, periodLabel } from '@/lib/economy/period';
import { absBackOn, dateWords, nextFigures } from '@/lib/economy/release-dates';
import type { EconomyIndicator, EconomyQuestion, EconomyRead, EconomyVerdict } from '@/lib/economy/types';
import { VerdictChip } from '@/components/economy/VerdictChip';
import { QUESTION_SHORT, dayMonth, keptWords, primaryFigure, secondaryFigure, sourceLinkWords } from '@/components/economy/economy-format';

const CONTRIBUTION_IDS = new Set([
  'contribHousehold',
  'contribPrivateInvestment',
  'contribGovernment',
  'contribPublicInvestment',
  'contribExports',
]);

/** A figure's own page, where it opens on a phone (explore-economy.html frame 3). */
const figureHref = (id: string) => `/economy/${id}`;

/** From 1280 a figure opens in the right panel; under it, as its own page, as the render's builder notes say. */
function inPanel() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1280px)').matches;
}

/** A click with a key held, or not with the main button, is the browser's: a new tab, a new window. */
function plainClick(event: MouseEvent) {
  return event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
}

/** Opens a figure in the panel from 1280. Under it the link goes to the figure's own page. */
type OpenFigure = (id: string, event: MouseEvent<HTMLAnchorElement>) => void;

const ROW = 'flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5';

/** A related figure. Every one but the figure whose detail this is opens as its own figure. */
function IndicatorRow({ indicator, current, open }: { indicator: EconomyIndicator; current?: string; open?: OpenFigure }) {
  const unavailable = !readable(indicator);
  const body = (
    <>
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
    </>
  );
  if (indicator.id === current) return <li className={`${ROW} py-2.5`}>{body}</li>;
  return (
    <li>
      <Link href={figureHref(indicator.id)} prefetch={false} onClick={(event) => open?.(indicator.id, event)} className="flex min-h-11 items-center gap-3 py-2.5 transition hover:bg-well/40">
        <div className={`${ROW} min-w-0 flex-1`}>{body}</div>
        <ChevronRight aria-hidden size={16} className="shrink-0 text-ink-3" />
      </Link>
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
                {sourceLinkWords(i)} <ArrowUpRight size={11} />
              </a>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The figures behind a verdict, with the contributions to growth under their own line, as the question card had them. */
function RelatedFigures({ question, current, open }: { question: EconomyQuestion; current: string; open?: OpenFigure }) {
  const contributions = question.indicators.filter((i) => CONTRIBUTION_IDS.has(i.id));
  const main = question.indicators.filter((i) => !CONTRIBUTION_IDS.has(i.id));
  const quarter = contributions.find((i) => i.period)?.period;
  return (
    <>
      {main.length > 0 && <ul className="divide-y divide-line">{main.map((i) => <IndicatorRow key={i.id} indicator={i} current={current} open={open} />)}</ul>}
      {contributions.length > 0 && (
        <div className="mt-3">
          <p className="text-[12px] font-medium text-ink-2">
            Where the {quarter ? periodLabel(quarter) : 'latest quarter'}&apos;s growth came from
          </p>
          <p className="text-xs text-ink-3">
            <Sentences plain headline="Percentage points of that quarter's growth." lines={['Imports and stock changes are not listed.']} />
          </p>
          <ul className="mt-1 divide-y divide-line">{contributions.map((i) => <IndicatorRow key={i.id} indicator={i} current={current} open={open} />)}</ul>
        </div>
      )}
    </>
  );
}

/** Why a tile has no figure. A fetched figure says when it was tried: a failed fetch is never cached, so it was this visit. */
function unavailableReason(i: EconomyIndicator, today?: string) {
  if (i.id === 'realWages') return 'No matching wages and prices.';
  // The RBA publishes each series in a statistical table, as the render says ("RBA table did not load."); the ABS answers figure by figure.
  return `${i.agency} ${i.agency === 'RBA' ? 'table' : 'figure'} did not load.${today ? ` Tried ${dayMonth(today)}.` : ''}`;
}

/** A move in the kit's tones: up when it is good for households, down when it is not, flat when neither. */
function householdTone(i: EconomyIndicator, line: SecondLine): 'up' | 'down' | 'flat' {
  const favourable = economySeriesById(i.id)?.favourable;
  if (!favourable || !line.move) return 'flat';
  return (line.move > 0) === (favourable === 'up') ? 'up' : 'down';
}

const TILE_TONE = { up: 'text-positive', down: 'text-negative', flat: 'text-ink-2' } as const;

/** Green when the move is good for households and red when it is not, by the series' own flag; the render's .flat grey when neither. */
function toneOf(i: EconomyIndicator, line: SecondLine) {
  return TILE_TONE[householdTone(i, line)];
}

/** explore-economy.html's .et: label, figure, the line under it, a 22px trend line, the period. */
const TILE = 'terminal-panel flex min-h-11 min-w-0 flex-col items-start gap-[1px] rounded-card px-[12px] pb-[8px] pt-[10px] text-left transition hover:border-blue/50';
const TILE_LABEL = 'w-full break-words text-small font-medium text-ink-3';
const TILE_FIGURE = 'w-full break-words font-mono text-[22px] font-bold leading-[1.15] tracking-[-0.02em] tabular-nums text-ink';
/** The tile quotes the dollar to two places, as drawn ("US$0.68"); its detail keeps the RBA's four. */
const tileAmount = (i: EconomyIndicator) => (i.unit === 'usd' ? `US$${i.value.toFixed(2)}` : drawnAmount(i));

function EconomyTile({ indicator: i, indicators, open, decision, today }: {
  indicator: EconomyIndicator;
  indicators: EconomyIndicator[];
  open: (event: MouseEvent<HTMLAnchorElement>) => void;
  decision: string | null;
  today?: string;
}) {
  const title = labelOf(i);
  // Read before the check below, which leaves nothing of the indicator's type once it fails.
  const href = figureHref(i.id);
  if (i.provenance === 'kept' && readable(i)) {
    // The last figure read: its own period first, then that it is not fresh. No change, colour or trend line, which would say it moved.
    const said = [companionWords(i, []), when(i), ...keptWords(i)].filter(Boolean);
    const name = i.id === 'cashRate' ? 'Average cash rate' : title;
    return (
      <Link href={href} prefetch={false} aria-label={`${name} ${tileAmount(i)}, ${said.map((line) => line.replace(/\.$/, '')).join(', ')}`} onClick={open} className={TILE}>
        <span className={TILE_LABEL}>{name}</span>
        <span className={TILE_FIGURE}>{tileAmount(i)}</span>
        {said.map((line) => <span key={line} className="text-small text-ink-3">{line}</span>)}
      </Link>
    );
  }
  if (!available(i)) {
    const reason = unavailableReason(i, today);
    return (
      <Link href={href} prefetch={false} aria-label={`${title} Not available. ${reason}`} onClick={open} className={TILE}>
        <span className={TILE_LABEL}>{title}</span>
        <span className="text-sub font-semibold text-ink-3">Not available</span>
        <span className="text-small text-ink-3">{reason}</span>
      </Link>
    );
  }
  const line = secondLine(i, indicators);
  // The cash rate's last line is its next decision, as drawn, so the reading's month moves up beside its change.
  const decided = i.id === 'cashRate' && decision;
  const change = decided && line.text ? `${line.text}, ${shortPeriod(i)}` : line.text;
  // It is the month's average. The name says so here: beside the change those words would not fit a phone's tile.
  const name = i.id === 'cashRate' ? 'Average cash rate' : title;
  // The year is in the detail's Next figures line; the tile says the day, as drawn ("Next decision 9 Feb").
  const foot = decided ? `Next decision ${decision.replace(/ \d{4}$/, '')}` : when(i);
  const figure = tileAmount(i);
  return (
    <Link href={href} prefetch={false} aria-label={`${name} ${[figure, change, foot].filter(Boolean).join(', ')}`} onClick={open} className={TILE}>
      <span className={TILE_LABEL}>{name}</span>
      <span className={TILE_FIGURE}>{figure}</span>
      {change ? <span className={`text-small font-semibold tabular-nums ${toneOf(i, line)}`}>{change}</span> : null}
      <span className="my-[2px] w-full"><IndicatorChart indicator={i} tiny /></span>
      <span className="text-small text-ink-3">{foot}</span>
    </Link>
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
  // As drawn, the finding carries no period: the two tiles it reads, GDP growth and GDP per person, name it just below.
  return lead
    ? <Notice kind={lead.kind} headline={lead.headline} lines={lines} />
    : <Notice headline={lines[0]} lines={lines.slice(1)} />;
}

/** The page carries the name the menu opens it by (nav-pages.ts). explore-economy.html heads it "Australia's economy". */
const ECONOMY_TITLE = 'Australian Economy';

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

/** The digest's rows, in the render's order. */
const DIGEST = ['cashRate', 'cpi', 'gdp', 'unemployment', 'savingRatio', 'dollar'];

/** "Oct 2026" as "Oct" and "23 Dec 2026" as "23 Dec", as the digest dates a row: the tiles above carry the year. */
const noYear = (period: string) => period.replace(/ \d{4}$/, '');

/** A figure inside a sentence: "+0.4%" reads as "0.4%" after "picked up to", and a fall keeps its minus. */
const plain = (figure: string) => figure.replace(/^\+/, '');

/**
 * One figure's move in the render's words ("Inflation rose to 4.9%, from 4.7%.", "Unemployment edged up to
 * 4.9%.", "Households saved more: 5.1% of income, from 4.8%.", "The dollar rose to US$0.68."). Null when
 * there is no earlier reading to compare it with.
 */
export function digestWords(i: EconomyIndicator): string | null {
  if (i.id === 'dollar') {
    // Read daily, so it is compared with a month before, as its tile is, and quoted to two places, as its tile is.
    const change = changeLine(i);
    if (!change.text) return null;
    return `The dollar ${change.move > 0 ? 'rose to' : change.move < 0 ? 'fell to' : 'held at'} US$${i.value.toFixed(2)}.`;
  }
  if (!Number.isFinite(i.previous) || i.history.length < 2) return null;
  const prior = plain(observation(i, i.previous));
  const latest = plain(observation(i, i.value));
  const held = prior === latest;
  const up = i.value > i.previous;
  // "The last figures" may be older than the period just before: across a left-out period each line names it.
  const gap = gapPeriod(i);
  const then = gap ? ` in ${periodLabel(gap)}` : '';
  // "Held" would speak for the period left out as well, so across a gap the two readings are only said to be the same.
  const same = (name: string, of = '') => (gap ? `${name} is ${latest}${of}, as it was in ${periodLabel(gap)}.` : `${name} held at ${latest}${of}.`);
  switch (i.id) {
    case 'gdp':
      // The year's growth has no earlier year's figure beside it here, so the digest compares the quarters.
      return held ? same('Growth', ' in the quarter') : `Growth ${up ? 'picked up' : 'slowed'} to ${latest} in the quarter, from ${prior}${then}.`;
    case 'unemployment': {
      if (held) return same('Unemployment');
      // A move of one tenth of a point is the render's "edged".
      const tenth = Math.abs(Number(i.value.toFixed(1)) - Number(i.previous.toFixed(1))).toFixed(1) === '0.1';
      // "Edged" names no earlier figure, so across a gap the line gives the figure and its period.
      return tenth && !gap ? `Unemployment edged ${up ? 'up' : 'down'} to ${latest}.` : `Unemployment ${up ? 'rose' : 'fell'} to ${latest}, from ${prior}${then}.`;
    }
    case 'savingRatio':
      return held ? same('Household saving', ' of income') : `Households saved ${up ? 'more' : 'less'}: ${latest} of income, from ${prior}${then}.`;
    default: {
      // It is the month's average, which can sit off the RBA's target, so it is not given the bare name.
      const label = i.id === 'cashRate' ? 'Average cash rate' : labelOf(i);
      return held ? same(label) : `${label} ${up ? 'rose' : 'fell'} to ${latest}, from ${prior}${then}.`;
    }
  }
}

/**
 * What moved, in plain sentences, as the render's digest. Each series is compared with its own
 * reading before: the data feed keeps no past packs, so it cannot compare pack with pack, and the
 * card's name and its closing note say so.
 */
function Digest({ indicators }: { indicators: EconomyIndicator[] }) {
  const rows = DIGEST
    .map((id) => indicators.find((i) => i.id === id))
    .filter(available)
    .flatMap((i) => {
      const words = digestWords(i);
      return words ? [{ i, words }] : [];
    });
  if (!rows.length) return null;
  return (
    <ListCard
      title="What changed since the last figures"
      foot={["Lyra's comparison of each figure with the reading before it.", "The RBA publishes charts only; these words are not the RBA's."]}
    >
      {rows.map(({ i, words }) => {
        // The RBA's cash rate chart draws its target; this figure is the month's average, so it is not given the chart's name.
        const from = i.id === 'cashRate' ? 'RBA monthly average' : packPlace(i.id)?.chart ?? i.agency;
        return (
          <li key={i.id} className="border-b border-line py-[10px] last:border-b-0">
            <p className="text-[15px] text-ink">{words}</p>
            <p className="mt-[2px] text-small text-ink-3">{from} · {noYear(shortPeriod(i))}</p>
          </li>
        );
      })}
    </ListCard>
  );
}

const CHART_CARD = 'terminal-panel min-w-0 rounded-panel p-[16px]';

/** A figure's name inside a sentence: "inflation", "the dollar", but "GDP growth" keeps its capitals. */
const inSentence = (name: string) => (/^[A-Z][a-z]/.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name);

/** Whose next date it is: "Next jobs growth figures"; the RBA decides its rate. */
const nextName = (i: EconomyIndicator) => (i.id === 'cashRate' ? 'Next cash rate decision' : `Next ${inSentence(labelOf(i))} figures`);

/** The same, with "the" where English wants it: "the cash rate", but "inflation". */
const TAKES_THE: ReadonlySet<string> = new Set(['cashRate', 'cpiTrimmed', 'participation', 'bondYield10', 'homeLoanRate', 'termsOfTrade', 'currentAccount']);
const asked = (i: EconomyIndicator) => `${TAKES_THE.has(i.id) ? 'the ' : ''}${inSentence(labelOf(i))}`;

/** What the row asks, once, when it is tapped. It asks for the figure only: Lyra holds nothing on why one moved. */
const askAbout = (i: EconomyIndicator): CardAsk => ({ question: `What is the latest on ${asked(i)} in Australia?`, card: 'Economy', about: asked(i) });

/**
 * An opened figure, as explore-economy.html frame 3 draws it: its label and period, the figure with its change
 * and companion, the chart, its parts and the next figures, then its Chart Pack section, Ask Lyra and what it
 * measures. The verdict it feeds is one line. The answer behind that verdict, the related figures and the
 * sources are one tap deeper, in What this means.
 */
function TileDetail({ indicator: i, indicators, question, ask, today, named = false, open }: {
  indicator: EconomyIndicator;
  /** Every figure on the page, where the companion series is found. */
  indicators: EconomyIndicator[];
  /** Absent for a context tile: it feeds no verdict, so there is no answer or related list to show. */
  question?: EconomyQuestion;
  /** Opens Ask with a question to start from. */
  ask: (ask: CardAsk) => void;
  today?: string;
  /** On its own page the label names the figure ("Inflation · year to Oct 2026"); the panel's title already does. */
  named?: boolean;
  /** From 1280 a related figure opens in the panel in place of this one. */
  open?: OpenFigure;
}) {
  const place = packPlace(i.id);
  const next = nextFigures(i.id, today);
  const period = when(i);
  const kept = keptWords(i);
  // A kept figure is not said to have moved: its change line is left out.
  const change: SecondLine = kept.length ? { text: '', move: 0 } : changeLine(i, drawnObservation);
  const companion = companionOf(i, indicators);
  const gone = companionMissing(i, indicators);
  const words = companionWords(i, kept.length ? [] : indicators);
  const aim = i.id === 'cpi' ? RBA_AIM : '';
  return (
    <>
      {readable(i) ? <>
        <HeadlineFigure
          label={named ? `${labelOf(i)} · ${period.replace(/^Year /, 'year ')}` : period}
          value={drawnAmount(i)}
          change={change.text ? change.text.charAt(0).toLowerCase() + change.text.slice(1) : undefined}
          tone={householdTone(i, change)}
          note={[words && `${words}.`, aim].filter(Boolean).join(' ') || undefined}
        />
        {kept.length ? <Notice headline={kept[0]} lines={kept.slice(1)} /> : null}
        <div className={CHART_CARD}><IndicatorChart indicator={i} opened /></div>
      </> : (
        <div className="flex flex-col">
          {named ? <span className={kitLabelClass}>{labelOf(i)}</span> : null}
          <span className="text-body font-semibold text-ink-2">Not available</span>
          <span className="text-xs text-ink-3">{unavailableReason(i, today)}</span>
        </div>
      )}
      {/* A figure that did not load still has its companion and its next release date. */}
      {(readable(i) || companion || gone || next) && (
        <ListCard label="The parts">
          {readable(i) ? <PlainRow name={i.id === 'cpi' ? 'Headline' : i.id === 'cashRate' ? 'Monthly average' : labelOf(i)} value={drawnAmount(i)} /> : null}
          {companion ? (
            <PlainRow
              name={companion.label}
              value={drawnAmount(companion.indicator)}
              second={companion.indicator.period === i.period ? undefined : when(companion.indicator)}
            />
          ) : null}
          {/* A companion that did not load has no tile to say so, so its row says it here, with the reason. */}
          {gone ? (readable(gone.indicator)
            ? <PlainRow name={gone.label} value={drawnAmount(gone.indicator)} second={`${when(gone.indicator)} · ${keptWords(gone.indicator)[1]!.replace(/\.$/, '')}`} />
            : <PlainRow name={gone.label} value="Not available" second={unavailableReason(gone.indicator, today)} />) : null}
          {/* With the figure itself missing, the date would read as the row above's, so it is named. */}
          {next ? <PlainRow name={readable(i) ? 'Next figures' : nextName(i)} value={`${next.agency} · ${next.date}`} /> : null}
        </ListCard>
      )}
      {question && <VerdictChip verdict={question.verdict} prefix={QUESTION_SHORT[question.id]} />}
      {/* Frame 3's card: the figure's Chart Pack section, Ask and what it measures, each a kit row. What it
          means, which the render does not draw, is one more row: the verdict's answer, its related
          figures and its sources, one tap deeper. One row opens at a time. */}
      <ListCard label="About this figure">
        {place && (
          <PlainRow
            icon={PieChart}
            group="research"
            name="In the Chart Pack"
            value={`${place.drawn} ${place.drawn === 1 ? 'chart' : 'charts'}`}
            href={`/economy/chart-pack?section=${place.slug}`}
            chevron
          />
        )}
        <PlainRow icon={Sparkles} group="research" name={`Ask Lyra about ${asked(i)}`} onClick={() => ask(askAbout(i))} chevron />
        <OpeningRow name="What this measures" openGroup={`economy-${i.id}`}>
          <p className="text-sub text-ink-2">{i.measures}</p>
          {/* The chart's credit names the publication, as drawn; the agency's own key for the series is kept here. */}
          <p className="break-words text-xs text-ink-3">Series: {i.seriesKey}</p>
          <div className="flex flex-wrap gap-x-4">
            {i.sourceUrl && <a className={externalClass} target="_blank" rel="noopener noreferrer" href={i.sourceUrl}>{sourceLinkWords(i)} <ArrowUpRight size={14} /></a>}
            {next && <a className={externalClass} target="_blank" rel="noopener noreferrer" href={next.url}>{next.agency === 'RBA' ? 'RBA schedule' : 'ABS calendar'} <ArrowUpRight size={14} /></a>}
          </div>
        </OpeningRow>
        {question && (
          <OpeningRow name="What this means" openGroup={`economy-${i.id}`}>
            <div className="space-y-2">
              <p className="text-sub leading-relaxed text-ink-2">{question.answer}</p>
              {question.wouldChange && (
                <p className="text-sub leading-relaxed text-ink-2"><span className="font-semibold text-ink">What would change this: </span>{question.wouldChange}</p>
              )}
              <p className="text-sub leading-relaxed text-ink-2"><span className="font-semibold text-ink">What this cannot tell you: </span>{question.cannotTell}</p>
              <h3 className="pt-1 text-sub font-semibold text-ink">Related figures</h3>
              <RelatedFigures question={question} current={i.id} open={open} />
              <SourceList indicators={question.indicators} />
            </div>
          </OpeningRow>
        )}
      </ListCard>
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
  const router = useRouter();
  const [opened, setOpened] = useState<string | null>(null);
  const indicators = useMemo(() => [...read.questions.flatMap((q) => q.indicators), ...read.context], [read]);
  const groups = useMemo(() => GROUPS.map(({ title, ids }) => {
    const rows = ids.map((id) => indicators.find((i) => i.id === id)).filter((item) => item !== undefined);
    for (const [id, companionId] of [['cpi', 'cpiTrimmed'], ['gdpPerCapita', 'population']]) {
      if (!ids.includes(id) || rows.some((i) => i.id === id && readable(i))) continue;
      const other = indicators.find((i) => i.id === companionId);
      if (available(other)) rows.push(other);
    }
    return { title, rows };
  }).filter((group) => group.rows.length > 0), [indicators]);
  const shown = useMemo(() => new Set(groups.flatMap((group) => group.rows.map((i) => i.id))), [groups]);
  // The notice counts the tiles that say "Not available" under it, as drawn, and names none: each says so itself.
  // A figure with no tile that did not load says so in the detail it sits in.
  const tiles = groups.flatMap((group) => group.rows);
  const blank = tiles.filter((i): boolean => !readable(i));
  // While the ABS has announced that it is switched off, its blanks say so: until the day it expects to be back, or until it answers.
  const backOn = indicators.some((i) => i.agency === 'ABS' && i.provenance === 'live') ? null : absBackOn(today);
  const waiting = backOn ? blank.filter((i) => i.agency === 'ABS').length : 0;
  const missing = blank.length - waiting;
  const kept = tiles.filter((i) => i.provenance === 'kept').length;
  const throughRba = tiles.filter((i) => i.kept?.via).length;
  const unrefreshed = kept - throughRba;
  const selected = indicators.find((i) => i.id === opened);
  const question = read.questions.find((q) => q.indicators.some((i) => i.id === opened));
  const decision = nextFigures('cashRate', today)?.date ?? null;
  // From 1280 a tile or a related figure opens in the panel; under it, its link opens the figure's own page.
  const open = useCallback<OpenFigure>((id, event) => {
    if (!inPanel() || !plainClick(event)) return;
    event.preventDefault();
    setOpened(id);
    // A related figure takes this panel over: start at its top, on Close, as a panel that has just opened does.
    const panel = event.currentTarget.closest('[role="dialog"]');
    if (!panel) return;
    panel.scrollTop = 0;
    panel.querySelector<HTMLElement>('button[aria-label="Close"]')?.focus();
  }, []);
  const close = useCallback(() => {
    setOpened(null);
    // Closing forgets a #growth the page was opened with, so Back does not open it again.
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }, []);
  useEffect(() => {
    function reveal() {
      const id = tileFor(read.questions, shown, window.location.hash.slice(1));
      if (!id) return;
      // Under 1280 the figure is its own page. The address is replaced, so Back returns to where the reader came from.
      if (inPanel()) setOpened(id);
      else router.replace(figureHref(id));
    }
    reveal();
    window.addEventListener('hashchange', reveal);
    return () => window.removeEventListener('hashchange', reveal);
  }, [read.questions, shown, router]);

  // `empty` counts what was read just now. With a last figure to show, the page shows it.
  if (read.empty && !indicators.some(readable)) {
    return <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={ECONOMY_TITLE} />
      <NoFigures />
    </div>;
  }

  return (
    <div className="mx-auto min-w-0 max-w-[1200px] space-y-[12px] pb-24 xl:pb-6">
      <PageHeader title={ECONOMY_TITLE} sub={kept > 0 ? 'Official figures · ABS and RBA' : 'Latest official figures · ABS and RBA'} />
      <Finding indicators={indicators} living={read.livingStandards} />
      {unrefreshed > 0 && (
        <Notice
          headline={`${COUNT[unrefreshed] ?? unrefreshed} ${unrefreshed === 1 ? 'figure' : 'figures'} couldn't be refreshed.`}
          lines={[unrefreshed === 1 ? 'It shows the last one Lyra read, with its date.' : 'Each shows the last one Lyra read, with its date.']}
        />
      )}
      {throughRba > 0 && (
        <Notice
          headline={`${COUNT[throughRba] ?? throughRba} ABS ${throughRba === 1 ? 'figure comes' : 'figures come'} through the RBA.`}
          lines={[throughRba === 1 ? "The ABS did not answer, so it shows the RBA's copy, with its date." : "The ABS did not answer, so each shows the RBA's copy, with its date."]}
        />
      )}
      {backOn && waiting > 0 && (
        <Notice
          headline={`The ABS has its service switched off until ${dayMonth(backOn)}.`}
          lines={[`${COUNT[waiting] ?? waiting} ${waiting === 1 ? 'figure is' : 'figures are'} waiting for it.`]}
        />
      )}
      {missing > 0 && (
        <Notice
          headline={`${COUNT[missing] ?? missing} ${missing === 1 ? 'figure' : 'figures'} could not be fetched.`}
          lines={['Lyra shows nothing in their place.']}
        />
      )}
      {groups.map(({ title, rows }) => (
        // The render's groups sit 4px further from the tiles above them than its 12px gap.
        <section key={title} className="space-y-[12px] pt-[4px]">
          <GroupLabel>{title}</GroupLabel>
          {/* Four across from 1280, so a group of four fills its row: at six the right third of the page stood empty. */}
          <div className="grid grid-cols-2 gap-[8px] md:grid-cols-3 xl:grid-cols-4">
            {rows.map((i) => <EconomyTile key={i.id} indicator={i} indicators={indicators} decision={decision} today={today} open={(event) => open(i.id, event)} />)}
          </div>
        </section>
      ))}
      <div className="grid min-w-0 gap-[12px] lg:grid-cols-2 lg:items-start">
        <PackCard today={today} />
        <Digest indicators={indicators} />
      </div>
      <SourceLine words="Figures: ABS and RBA, fetched by Lyra." href="/economy/how-to-read" linkLabel="How to read these" />
      <DetailDrawer open={!!selected} onClose={close} title={selected ? labelOf(selected) : ''}>
        {selected ? <TileDetail key={selected.id} indicator={selected} indicators={indicators} question={question} ask={(asked) => { close(); openLauncher('chat', asked); }} today={today} open={open} /> : null}
      </DetailDrawer>
    </div>
  );
}

/** Nothing could be fetched: say so, offer to try again, and point to the agencies' own figures. */
function NoFigures() {
  return (
    <>
      <Notice kind="trouble" headline="No official figures available" lines={['Lyra could not reach the ABS or RBA.']} />
      <Action onClick={() => window.location.reload()}>Try again</Action>
      <div className="flex flex-wrap gap-x-4">
        <a className={externalClass} href="https://www.abs.gov.au/statistics/economy" target="_blank" rel="noopener noreferrer">ABS economy statistics</a>
        <a className={externalClass} href="https://www.rba.gov.au/statistics/" target="_blank" rel="noopener noreferrer">RBA statistics</a>
      </div>
    </>
  );
}

/**
 * One figure as its own page (/economy/<figure>), how frame 3 opens on a phone: the render's back row,
 * "Australian Economy", over the figure's detail. Its related figures open their own pages.
 */
export function EconomyFigure({ read, id, today }: { read: EconomyRead; id: string; today?: string }) {
  const indicators = useMemo(() => [...read.questions.flatMap((q) => q.indicators), ...read.context], [read]);
  const indicator = indicators.find((i) => i.id === id);
  const question = read.questions.find((q) => q.indicators.some((i) => i.id === id));
  return (
    <div className="mx-auto min-w-0 max-w-2xl space-y-[12px] pb-24 xl:pb-6">
      <PageHeader title={ECONOMY_TITLE} backFallback="/economy" />
      {!indicator || (read.empty && !readable(indicator))
        ? <NoFigures />
        : <TileDetail indicator={indicator} indicators={indicators} question={question} ask={(asked) => openLauncher('chat', asked)} today={today} named />}
    </div>
  );
}
