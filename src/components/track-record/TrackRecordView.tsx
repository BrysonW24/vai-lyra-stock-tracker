'use client';

import { ChartPie, Clock, Gauge, List, Percent, Ruler } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Action, EmptyState, HeadlineFigure, ListCard, Notice, PlainRow, SourceLine } from '@/components/ScreenKit';
import { ChartOutline, MoveBars } from '@/components/ScreenKitCharts';
import { OpeningRow, PageHeader } from '@/components/ScreenKitForms';
import { DataMark } from '@/components/phone/DataLabel';
import { ShareButton } from '@/components/native/ShareButton';
import { howItWorks } from '@/lib/how-it-works-links';
import { MEANINGFUL_EDGE_PCT, NEW_SETUP_AFTER_DAYS, ROUND_TRIP_COST_PCT, type ScoreTest, type ScoreTestHorizon, type YardstickComparison } from '@/lib/score-test';
import type { FlagCalibration } from '@/lib/flag-calibration';
import { gapShowsFrom, scoreVerdict, strongMonth, verdictProgress, type VerdictProgress } from '@/lib/score-verdict';
import type { PicksProof } from '@/lib/picks-proof';
import { STATUS_WORD } from '@/lib/score-words';
import { ProofCard, ProofFailed } from './ProofCard';
import { ProofIdeas, useIdeasOpen } from './ProofIdeas';
import { PretendTradesCard, usePretendTrades } from './PretendTrades';
import { SignalList } from './SignalList';
import { ByHowMuchCard, HowSureIsThis, NotYetStrongCard, StrongerFlagsCard, flagsWhen } from './StrongerFlags';
import {
  type TrackRecord,
  type HorizonStat,
  formatPct,
  dateWithAge,
  dayWords,
  daysSince,
  MIN_SAMPLE_FOR_CONFIDENCE,
  roseCount,
} from '@/lib/track-record';

interface TrackRecordResponse extends TrackRecord {
  ok: boolean;
  demo?: boolean;
  window: { from: string; to: string } | null;
  /** When these figures were worked out. The page is given the last good answer while a new one is measured. */
  measuredAt?: string;
  /** Left out of replies cached before the test existed. */
  scoreTest?: ScoreTest | null;
  /** The flags counted by score. Left out of replies cached before it existed. */
  calibration?: FlagCalibration | null;
  /** Signals from small companies, left out of these figures. */
  smallLeftOut?: number;
  /** Every Strong idea against the fund. Null when it could not be worked out; left out of replies cached before it existed. */
  proof?: PicksProof | null;
}

/** The page's one name, here, in the menu and on every link to it (ruled 26 Dec 2026). What it holds goes under it. */
const TITLE = 'Track Record';
const UNDER_TITLE = 'How past signals did';

const STATUS_LABEL: Record<string, string> = {
  strong_setup: 'Strong setup',
  watchlist_setup: STATUS_WORD.watchlist_setup,
};

/** A count with thousands separators: 12688 reads as 12,688. */
export const withCommas = (n: number): string => n.toLocaleString('en-US');

/** Every count in a status group is setups: the route counts a stock once in four weeks. */
const setups = (n: number): string => `${withCommas(n)} setup${n === 1 ? '' : 's'}`;

/**
 * Until the Strong tier's 20-day average leads the Forming tier's by a point (`MEANINGFUL_EDGE_PCT`), say
 * so in plain words: the word "Strong" is a score band, not a measured promise of better returns (row 433,
 * V4-062). Returns null when either is not measured or the lead is that clear.
 */
export function tierComparisonLines(groups: Array<{ signalStatus: string; horizons: HorizonStat[] }>): [string, string] | null {
  const avg = (status: string) => groups.find((g) => g.signalStatus === status)?.horizons.find((h) => h.horizon === '20d');
  const strong = avg('strong_setup');
  const watch = avg('watchlist_setup');
  // Two averages are compared only when each rests on enough results to read.
  if (!strong || !watch || strong.n < MIN_SAMPLE_FOR_CONFIDENCE || watch.n < MIN_SAMPLE_FOR_CONFIDENCE || strong.avgReturnPct === null || watch.avgReturnPct === null) return null;
  // To two places, so a lead of exactly a point is not lost to how decimals are stored (2.3 less 1.3).
  const lead = Number((strong.avgReturnPct - watch.avgReturnPct).toFixed(2));
  if (lead >= MEANINGFUL_EDGE_PCT) return null;
  return [
    `So far the Strong tier ${lead > 0 ? 'is not clearly ahead of' : 'has not done better than'} the Forming tier over 20 days (average ${formatPct(strong.avgReturnPct)} against ${formatPct(watch.avgReturnPct)}).`,
    'Strong means a higher score, not a measured edge.',
  ];
}

/** The same note as one line of words. */
export function tierComparisonNote(groups: Array<{ signalStatus: string; horizons: HorizonStat[] }>): string | null {
  return tierComparisonLines(groups)?.join(' ') ?? null;
}

function statusLabel(status: string): string {
  return STATUS_LABEL[status] ?? status.replace(/_/g, ' ');
}

/**
 * One holding period as the drawing's row: how long, how many setups it rests on, the win rate and its
 * bar. No rate where no setup has got that far, and none under the same minimum a group needs: two
 * results must never read as 100%. `full` adds the average and middle return, under By score band.
 */
function HorizonRow({ stat, full = false }: { stat: HorizonStat; full?: boolean }) {
  const days = Number(stat.horizon.replace('d', ''));
  const name = `${days} day${days === 1 ? '' : 's'}`;
  if (stat.n === 0) return <PlainRow name={name} second="Not measured yet" />;
  if (stat.n < MIN_SAMPLE_FOR_CONFIDENCE || stat.winRatePct === null) {
    return <PlainRow name={name} second={`${roseOf(stat)} rose above costs`} />;
  }
  const second = full
    ? `${setups(stat.n)} · average ${formatPct(stat.avgReturnPct)} · middle ${formatPct(stat.medianReturnPct)}`
    : setups(stat.n);
  // The rate and its bar stay neutral: tinting a rate by the sign of its average once painted a sub-50%
  // rate green (2026-08-11 audit).
  return <PlainRow name={name} value={`${stat.winRatePct.toFixed(0)}%`} second={second} progress={stat.winRatePct / 100} />;
}

/** A handful as its count, "4 of 6": how many rose above costs, of how many measured. No rate is made of it. */
function roseOf(stat: HorizonStat): string {
  return `${withCommas(roseCount(stat) ?? 0)} of ${withCommas(stat.n)}`;
}

/** The win rate in a line, for the closed row: the figure itself is one tap down. */
function roseWords(month: HorizonStat | undefined): string {
  if (!month || month.n === 0) return 'Not measured yet';
  if (month.n < MIN_SAMPLE_FOR_CONFIDENCE || month.winRatePct === null) return `${roseOf(month)} after 20 days`;
  return `${month.winRatePct.toFixed(0)}% after 20 days`;
}

/**
 * One yardstick's row: the gap between setups and holding after costs, and how many setups it rests on. What
 * each side returned is one tap down (`bothSides`): it is the same Strong figure in both rows, so on the first
 * view it was said twice.
 */
function YardstickRow({ name, result, note = '' }: { name: string; result: YardstickComparison | null; /** After the count, such as ", from today's list". */ note?: string }) {
  if (!result) return <PlainRow name={name} second="Not measured yet" />;
  // Nothing is averaged from a handful: its count is said, and when the average starts.
  if (result.n < MIN_SAMPLE_FOR_CONFIDENCE) return <PlainRow name={name} second={`${setups(result.n)}, no average until ${MIN_SAMPLE_FOR_CONFIDENCE}`} />;
  // No colour on the gap: whether it is more than luck is the verdict's to say.
  return (
    <PlainRow
      name={name}
      value={pct(result.differencePct)}
      second={`${withCommas(result.n)} setups${note}`}
    />
  );
}

/**
 * What each side of a gap returned, for "How the test works"; null where the row prints no gap. `setupPct` is
 * the setups' return BEFORE costs (src/lib/score-test.ts); only the gap has the costs taken off, and the costs
 * line sits beside this one, so a reader's own sum comes to the gap (Lyra-data, 24 Dec 2026).
 */
function bothSides(name: string, result: YardstickComparison | null | undefined): string | null {
  if (!result || result.n < MIN_SAMPLE_FOR_CONFIDENCE) return null;
  return `${name}: ${withCommas(result.n)} setups ${pct(result.setupPct)} before costs, holding ${pct(result.yardstickPct)}.`;
}

/**
 * One four-week stretch of Strong setups against the average scanned stock: its first day, how many setups
 * and their average gap after costs. The test works these out (src/lib/score-test.ts); the page never
 * counts them itself. A reply from before the test returned them carries none, and the picture is not drawn.
 */
export interface StretchGap {
  from: string;
  n: number;
  differencePct: number;
}

const stretchesOf = (month: ScoreTestHorizon): StretchGap[] => (month as ScoreTestHorizon & { stretches?: StretchGap[] }).stretches ?? [];

/** The most bars the picture draws, about half a year: six rows keep the picture and both yardstick rows on a phone's first view. */
export const STRETCHES_SHOWN = 6;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A percent to one place that never reads "-0.0%": a figure that rounds to nothing is on neither side. */
function pct(value: number): string {
  return `${points(value).text}%`;
}

/** A gap in points to one place, signed, and never "-0.0". */
function points(gap: number): { value: number; text: string } {
  const value = Math.round(gap * 10) / 10 || 0;
  return { value, text: `${value > 0 ? '+' : ''}${value.toFixed(1)}` };
}

const DAY_MS = 86_400_000;
const STRETCH_MS = 28 * DAY_MS;

/**
 * The stretches in order with the empty ones put back. The test leaves out a stretch with nothing measured, so
 * two bars can be more than four weeks apart: each missing stretch gets its own row, named by its first day,
 * with no bar. `gap` is null on those.
 */
function withEmptyStretches(gaps: StretchGap[]): Array<{ from: string; gap: number | null }> {
  const counted = gaps.filter((gap) => gap.n > 0 && Number.isFinite(gap.differencePct)).sort((a, b) => a.from.localeCompare(b.from));
  const rows: Array<{ from: string; gap: number | null }> = [];
  for (const [i, stretch] of counted.entries()) {
    if (i > 0) {
      const last = Date.parse(counted[i - 1].from);
      const missing = Math.round((Date.parse(stretch.from) - last) / STRETCH_MS) - 1;
      for (let step = 1; step <= missing; step++) rows.push({ from: new Date(last + step * STRETCH_MS).toISOString().slice(0, 10), gap: null });
    }
    rows.push({ from: stretch.from, gap: stretch.differencePct });
  }
  return rows;
}

/** One bar for each four weeks: right is ahead of the average scanned stock, left is behind. */
function StretchBars({ gaps }: { gaps: StretchGap[] }) {
  const all = withEmptyStretches(gaps);
  if (all.length === 0) return null;
  const shown = all.slice(-STRETCHES_SHOWN);
  // The year is said only when the bars cross one, so two stretches never share a name.
  const years = new Set(shown.map((row) => row.from.slice(0, 4)));
  const name = (day: string): string => {
    const [year, month, date] = day.split('-').map(Number);
    return `${date} ${MONTHS[month - 1]}${years.size > 1 ? ` ${String(year).slice(2)}` : ''}`;
  };
  return (
    <li className="border-b border-line pb-[12px] pt-[8px]">
      <h3 className="text-body font-[650] text-ink">Against the average scanned stock</h3>
      {/* One sentence: the bars are signed and coloured, so which side is ahead needs no words. */}
      <p className="mb-[8px] mt-[2px] text-xs text-ink-3">
        {all.length > shown.length ? `Latest ${shown.length} of ${all.length} four-week bars, points after costs.` : 'Four weeks a bar, points after costs.'}
      </p>
      <MoveBars
        label="Strong setups against the average scanned stock, four weeks to a bar"
        rows={shown.map((row) => ({ name: name(row.from), ...(row.gap === null ? { value: 0, text: 'none' } : points(row.gap)) }))}
      />
    </li>
  );
}

/** Four years of dots. A test that needs more says so in its words alone. */
const DOTS_MOST = 52;

/** When the verdict is due, as a row of dots: one for each four-week stretch the test needs, filled once measured. */
function VerdictDots({ done, needed, about }: VerdictProgress) {
  return (
    <li className="border-b border-line py-[12px]">
      {needed <= DOTS_MOST ? (
        <span aria-hidden data-verdict-dots className="mb-[8px] flex flex-wrap gap-[6px]">
          {Array.from({ length: needed }, (_, i) => (
            <span key={i} className={`h-[10px] w-[10px] rounded-full ${i < done ? 'bg-blue' : 'border border-ink-3'}`} />
          ))}
        </span>
      ) : null}
      <p className="text-sub font-semibold text-ink">{`${done} of ${needed} four-week stretches measured`}</p>
      <p className="mt-[2px] text-xs text-ink-3">{`Verdict about ${about}`}</p>
    </li>
  );
}

/** Two missed nights. The record is measured after each night's results, and again when someone opens the page. */
const MEASURED_LATE_MS = 2 * DAY_MS;

/** "Measured 25 Dec", in the reader's own day; over two days old, that nothing newer has been measured. Null when a reply gives no time. */
function measuredWords(measuredAt: string | undefined, now: Date): string | null {
  const at = new Date(measuredAt ?? '');
  if (Number.isNaN(at.getTime())) return null;
  const day = `Measured ${at.getDate()} ${MONTHS[at.getMonth()]}`;
  return now.getTime() - at.getTime() > MEASURED_LATE_MS ? `${day}, and the measuring has not run since` : day;
}

/**
 * The page's answer, first and largest: does the score beat simply holding? Two or three words, ONE sentence
 * on what they mean for a reader, then the picture and the two comparisons they rest on. Nothing else: the
 * founder's "why so much writing" (24 December 2026) is about this view, so every rule and gap size is one tap
 * down. Two dates stay: the day it was all measured, since a kept answer can be 30 days old, and while it is too
 * early, about when the verdict comes, as a row of dots (the design review he approved on 25 December 2026). A fail is said as plainly as a pass (src/lib/score-verdict.ts). The figure stays in ink: only
 * the bars are green and red.
 */
export function ScoreVerdictCard({ test, measuredAt, now = new Date(), besideProof = false }: { test: ScoreTest; measuredAt?: string; now?: Date; /** The ideas are on the page too, which count stocks that left the list: say that this average cannot. */ besideProof?: boolean }) {
  const month = strongMonth(test);
  const verdict = scoreVerdict(test);
  const measured = measuredWords(measuredAt, now);
  const progress = verdictProgress(test, now.toISOString().slice(0, 10));
  return (
    <ListCard label="Does the score beat simply holding?">
      <li className="border-b border-line py-[12px]">
        <HeadlineFigure label="Does the score beat simply holding?" value={verdict.short} sub={verdict.say} />
        {measured ? <p className="mt-[4px] text-xs text-ink-3">{measured}</p> : null}
      </li>
      {/* Which of the two scores was tested, beside the reading-list line: a reader's screens show the other one. */}
      {test.basis === 'hourly' ? (
        <li data-tested-basis className="border-b border-line py-[12px] text-xs text-ink-3">
          <p>Tested on scores from hourly prices.</p>
          <p>Most other screens use daily prices.</p>
        </li>
      ) : null}
      {progress ? <VerdictDots {...progress} /> : null}
      {month ? <StretchBars gaps={stretchesOf(month)} /> : null}
      <YardstickRow name="Average scanned stock" result={month?.scan ?? null} note={besideProof ? ", from today's list" : ''} />
      <YardstickRow name="Nasdaq-100 fund" result={month?.index ?? null} />
    </ListCard>
  );
}

/**
 * How the test works, one tap down: the whole verdict in sentences, the first count's gaps, and the rules.
 * The counting changed after some results had been seen, so the first count always stands beside this one.
 */
export function HowTheTestWorks({ test, today = new Date().toISOString().slice(0, 10), withProof = false }: { test: ScoreTest; today?: string; /** Adds how the ideas are set against the fund. */ withProof?: boolean }) {
  const verdict = scoreVerdict(test);
  const lines = [...verdict.detail, firstCountWords(test)].filter((line): line is string => line !== null);
  const month = strongMonth(test);
  const facts = [
    // What each row's gap is made of: the rows on the first view print the gap and the count only.
    ...[bothSides('Average scanned stock', month?.scan), bothSides('Nasdaq-100 fund', month?.index)].filter((fact): fact is string => fact !== null),
    // Null or absent when the score has never changed since the test began: then nothing is said.
    ...(test.restartedOn ? [`The score changed on ${dayWords(test.restartedOn)}, so the test started again.`] : []),
    // A reply cached before the counting changed is still counted the first way.
    ...(test.firstCounting
      ? [
          'Each stock counts once in each four-week stretch.',
          `The test first counted a stock again once it had been out of the band for ${NEW_SETUP_AFTER_DAYS} days.`,
          'That changed on 24 Dec 2026, after some results had been seen.',
        ]
      : [`Each setup counts once, until its stock has been out of the band for ${NEW_SETUP_AFTER_DAYS} days.`]),
    // The rows under these say it in the ideas' own words, when the ideas are on the page.
    ...(withProof ? [] : [`${ROUND_TRIP_COST_PCT}% comes off for trading costs.`]),
    'To pass, Strong setups must beat both, in rising and in falling markets.',
  ];
  // How much the result can be trusted yet, worked out from how far setups scatter. A reply cached before the
  // test named what it waits on carries none, and a day already gone is not a promise.
  const waiting = test.waitingOn ?? null;
  if (waiting) {
    const against = waiting.yardstick === 'scan' ? 'the average scanned stock' : 'the fund';
    facts.push(`Against ${against}, the history so far could only show a gap of about ${waiting.detectablePct.toFixed(1)} points.`);
    if (waiting.enoughFrom > today) {
      facts.push(gapShowsFrom(waiting.enoughFrom, today), 'If no clear gap shows by then, the score does not pass.');
    }
  }
  const notice = <Notice kind={verdict.kind} headline={verdict.headline} lines={lines} facts={facts} />;
  if (!withProof) return notice;
  return (
    <div className="grid gap-[12px]">
      {notice}
      <ul aria-label="How each idea is set against the fund">
        {PROOF_RULES.map(([name, second]) => <PlainRow key={name} tall name={name} second={second} />)}
      </ul>
    </div>
  );
}

/** How the ideas card counts, as track-record-proof-v3.html words it. */
const PROOF_RULES = [
  ['Same money, same hour', 'US$1,000 in each idea and in the fund, for 20 trading days'],
  ['Each stock counts once', 'in each four weeks'],
  [`${ROUND_TRIP_COST_PCT}% comes off each idea`, 'for trading costs, and nothing off the fund'],
  ['The fund is the Nasdaq-100, QQQ', 'Home uses the S&P 500, so the two differ'],
  ['Average scanned stock', "From today's list, without the stocks that left it"],
  ['Scores from hourly prices', 'Most other screens use daily prices'],
  ['Added up, not one account', 'Ideas overlap, so no portfolio made this'],
] as const;

/** The gaps as the test first counted them; null on too few setups to read, and on a reply from before the change. */
function firstCountWords({ firstCounting }: ScoreTest): string | null {
  const gapOf = (result: YardstickComparison | null | undefined, against: string) =>
    result && result.n >= MIN_SAMPLE_FOR_CONFIDENCE ? `${formatPct(result.differencePct)} against ${against}` : null;
  const gaps = [
    gapOf(firstCounting?.scan, 'the average scanned stock'),
    gapOf(firstCounting?.index, 'the fund'),
  ].filter((gap): gap is string => gap !== null);
  return gaps.length ? `As the test first counted setups, the gap was ${gaps.join(' and ')}.` : null;
}

/** Under the page once the ideas are on it: where the prices are from and what they leave out. */
const PROOF_SOURCE = [
  { text: 'Yahoo Finance prices, after costs' },
  { text: 'Dividends left out of ideas and fund' },
  { text: 'Past results do not predict the next one' },
];

const STALE_RECORD_DAYS = 14;

/** `mine` is for someone with an account here: it adds their own pretend trades, read apart from the public record. */
export function TrackRecordView({ mine = false }: { mine?: boolean } = {}) {
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<TrackRecordResponse | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const pretend = usePretendTrades(mine);
  const ideas = useIdeasOpen();
  const [trying, setTrying] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch('/api/track-record')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`track record ${r.status}`))))
      .then((json: TrackRecordResponse) => {
        if (!alive) return;
        // A reply with no groups is not a record: say so rather than read it as one.
        if (!json || !Array.isArray(json.groups)) throw new Error('track record unreadable');
        setData(json);
        setState('ready');
      })
      // A second try that fails leaves the figures already on the page.
      .catch(() => alive && setState((now) => (now === 'ready' ? now : 'error')))
      .finally(() => alive && setTrying(false));
    return () => {
      alive = false;
    };
  }, [attempt]);

  const measured = state === 'ready' && data !== null && data.provenance === 'measured' && data.groups.length > 0;
  // The figures on the page itself are never drawn from a demo reply; By score band marks those as a sample.
  const strong = measured && !data.demo ? data.groups.find((group) => group.signalStatus === 'strong_setup') : undefined;
  const strongMonth = strong?.horizons.find((row) => row.horizon === '20d');
  // The figure counts Strong setups, so it is measured since the first of those. A reply cached before
  // bands carried their oldest date falls back to the record's first signal of any band.
  const since = strong?.oldest ?? data?.window?.from ?? null;
  const tier = measured ? tierComparisonLines(data.groups) : null;
  // The test is never drawn from a demo reply, and a reply cached before the test existed carries none.
  const test = measured && !data.demo ? (data.scoreTest ?? null) : null;

  // As the test: never from a demo reply. Without `against` it was kept from before the chart, and is not drawn.
  const calibration = test && data?.calibration?.against ? data.calibration : null;
  const against = calibration?.against;

  // As the test. Undefined on a reply from before the ideas were sent: then nothing is said about them.
  const proof = test ? data?.proof : undefined;
  const withProof = proof !== undefined;
  if (proof && ideas.open) return <ProofIdeas proof={proof} onBack={ideas.back} />;

  // Under whatever the record comes to: a person's own trades do not wait on the public record being readable.
  const pretendTrades = <PretendTradesCard read={pretend.read} onRetry={pretend.retry} mine={mine} />;

  return (
    <div className={`mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6 ${test ? 'xl:max-w-none' : ''}`}>
      <PageHeader title={TITLE} sub={calibration ? flagsWhen(calibration) : UNDER_TITLE} />

      {state === 'loading' && (
        // The shape the verdict card will take, so the page does not jump when it arrives.
        <section aria-busy="true" aria-label="Does the score beat simply holding?" className="terminal-panel rounded-panel px-4 pt-4">
          <p role="status" className="pb-[12px] text-sub text-ink-3">
            Measuring the record...
          </p>
          <ChartOutline />
        </section>
      )}

      {state === 'error' && (
        <>
          {/* One sentence: the button under it says what to do. */}
          <Notice kind="trouble" headline="Could not load the track record." />
          <Action quiet wide onClick={() => { setState('loading'); setAttempt((value) => value + 1); }}>Try again</Action>
          {pretendTrades}
        </>
      )}

      {state === 'ready' && data && !measured && (
        <>
          <section aria-label="Not measured yet" className="terminal-panel rounded-panel">
            {/* Signals but no group: the score has just changed, and the count started again with it. */}
            <EmptyState icon={Clock} line={data.provenance === 'measured' && !data.demo ? 'No results since the score last changed.' : 'Not measured yet.'} />
          </section>
          {pretendTrades}
          <SourceLine words={data.demo ? 'Solo has no outcome history connected.' : 'Lyra never shows a rate it has not measured.'} href={howItWorks('trackRecord')} />
        </>
      )}

      {measured && (
        <>
          {data.window && daysSince(data.window.to) >= STALE_RECORD_DAYS && (
            // One sentence: the date carries its age ("31 Jul 2026, 129 days ago"), which says it is not current.
            <Notice kind="caution" headline={`The newest signal is from ${dateWithAge(data.window.to)}.`} />
          )}

          <div className={!test ? 'grid gap-[12px]' : `grid gap-[12px] xl:items-start xl:gap-[16px] ${withProof ? 'xl:grid-cols-[2fr_3fr] xl:grid-rows-[auto_1fr_auto]' : 'xl:grid-cols-[3fr_2fr]'}`}>
            {test ? <ScoreVerdictCard test={test} measuredAt={data.measuredAt} besideProof={withProof} /> : null}
            {/* Under the verdict on a phone. On a laptop it is the wide side, beside the verdict and the rows. */}
            {withProof ? (
              <div className="min-w-0 xl:col-start-2 xl:row-span-2 xl:row-start-1">
                {proof ? <ProofCard proof={proof} onOpen={ideas.show} /> : <ProofFailed trying={trying} onRetry={() => { setTrying(true); setAttempt((value) => value + 1); }} />}
              </div>
            ) : null}
            {/* On a laptop the chart and its two cards are a row of their own under the verdict, side by side as drawn. */}
            {test && calibration ? (
              <div className={`min-w-0 ${withProof ? 'xl:col-start-2 xl:row-start-3' : 'xl:col-start-1 xl:row-start-2'}`}>
                <StrongerFlagsCard calibration={calibration} passed={test.passMark === 'passed'} />
              </div>
            ) : null}
            {calibration ? (
              <div className={`grid gap-[12px] empty:hidden ${withProof ? 'xl:col-start-1 xl:row-start-3' : 'xl:col-start-2 xl:row-start-2'}`}>
                {/* On a phone it is one tap down, behind each bar. */}
                {against && calibration.strong.againstAverage ? (
                  <div className="hidden xl:block">
                    <ByHowMuchCard against={against} title="By how much" />
                  </div>
                ) : null}
                {calibration.forming?.againstAverage ? <NotYetStrongCard band={calibration.forming} /> : null}
              </div>
            ) : null}

            <div className={`grid gap-[12px] ${withProof ? 'xl:col-start-1 xl:row-start-2' : test ? 'xl:col-start-2 xl:row-start-1' : ''}`}>
              <ListCard>
                {/* The win rate, one tap down: on its own at the top it read as "it works" on a day the test
                    says that is not shown. */}
                {strong && (
                  <OpeningRow name="How often Strong setups rose" second={roseWords(strongMonth)} icon={Percent} group="practice" chevron="right">
                    <div className="grid gap-[12px]">
                      {strongMonth && strongMonth.n >= MIN_SAMPLE_FOR_CONFIDENCE && strongMonth.winRatePct !== null && (
                        <div role="group" aria-label="20-day performance">
                          <HeadlineFigure
                            label="Strong setups above costs after 20 days"
                            value={`${strongMonth.winRatePct.toFixed(0)}%`}
                            unit={`of ${withCommas(strongMonth.n)}`}
                            note={since ? `Measured since ${dayWords(since)}.` : undefined}
                          />
                        </div>
                      )}
                      <ul aria-label="Strong setups by how long you wait">
                        {strong.horizons.map((stat) => (
                          <HorizonRow key={stat.horizon} stat={stat} />
                        ))}
                      </ul>
                    </div>
                  </OpeningRow>
                )}
                <OpeningRow name="By score band" icon={ChartPie} group="practice" chevron="right">
                  <div className="grid gap-[12px]">
                    {/* How many signals the record holds and the days they span. totalOutcomes counts every
                        stored row, measured or not, so it is "recorded"; each figure states its own count. */}
                    <p className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
                      {data.demo ? <DataMark kind="sample" /> : null}
                      <span>
                        {withCommas(data.totalOutcomes)} signals recorded{data.window ? `, ${dayWords(data.window.from)} to ${dayWords(data.window.to)}` : ''}.
                        {data.smallLeftOut ? ` ${withCommas(data.smallLeftOut)} more, from small companies, ${data.smallLeftOut === 1 ? 'is' : 'are'} left out of these figures.` : ''}
                        {data.measuredAt ? ` Measured ${dayWords(new Date(data.measuredAt).toLocaleDateString('en-CA'))}.` : ''}
                      </span>
                    </p>
                    {tier ? <Notice kind="caution" headline={tier[0]} lines={[tier[1]]} /> : null}
                    {data.groups.map((group) => {
                      const label = statusLabel(group.signalStatus);
                      const thin = group.totalRows < MIN_SAMPLE_FOR_CONFIDENCE;
                      const month = group.horizons.find((row) => row.horizon === '20d');
                      return (
                        <section key={group.signalStatus} aria-label={label}>
                          <h3 className="flex items-baseline justify-between gap-3 text-sub font-semibold text-ink">
                            <span>{label}</span>
                            <span className="shrink-0 text-xs font-normal text-ink-3">
                              {setups(group.totalRows)}
                              {thin ? ' · still measuring' : ''}
                            </span>
                          </h3>
                          {group.newest ? <p className="mt-0.5 text-xs text-ink-3">Newest signal here: {dateWithAge(group.newest)}.</p> : null}
                          {thin ? (
                            <div className="mt-1 text-sub text-ink-2">
                              <p>{month && month.n > 0 ? `After 20 days, ${roseOf(month)} rose above costs.` : 'None has a 20-day result yet.'}</p>
                              <p>Under {MIN_SAMPLE_FOR_CONFIDENCE} setups, Lyra shows the count and no rate.</p>
                            </div>
                          ) : (
                            <ul aria-label={`${label} by how long you wait`}>
                              {group.horizons.map((stat) => (
                                <HorizonRow key={stat.horizon} stat={stat} full />
                              ))}
                            </ul>
                          )}
                        </section>
                      );
                    })}
                    {data.signalTypes.length > 0 ? (
                      <p className="text-xs text-ink-3">Signal types counted: {data.signalTypes.map((type) => type.replace(/_/g, ' ')).join(', ')}.</p>
                    ) : null}
                  </div>
                </OpeningRow>
                {/* Not drawn from a sample: the list is only the signals Lyra has measured. */}
                {!data.demo && (
                  <OpeningRow name="Every signal and what happened" icon={List} group="practice" chevron="right">
                    <SignalList recorded={data.totalOutcomes} bandName={statusLabel} />
                  </OpeningRow>
                )}
                {calibration?.strong.againstAverage ? (
                  <OpeningRow name="How sure is this?" second="The likely range for each count" icon={Gauge} group="practice" chevron="right">
                    <HowSureIsThis bands={calibration.bands} />
                  </OpeningRow>
                ) : null}
                {test ? (
                  <OpeningRow name="How the test works" icon={Ruler} group="practice" chevron="right">
                    <HowTheTestWorks test={test} withProof={withProof} />
                  </OpeningRow>
                ) : null}
              </ListCard>

              {pretendTrades}

              {/* Drawn on every screen: where there is no share sheet, it copies the link. It names what it sends,
                  since a reader's own trades are above it and are never sent. */}
              <ShareButton
                variant="wide"
                copyWithoutSheet
                label="Share the score test"
                title="Lyra - measured signal track record"
                text="How Lyra's signals have actually resolved - real labelled outcomes, not a backtest."
                url="/track-record"
              />
              {/* One sentence: how it is counted is behind the link and in "How the test works". */}
              {withProof ? (
                <SourceLine lines={PROOF_SOURCE} href={howItWorks('trackRecord')} />
              ) : (
                <SourceLine words={`Measured on Yahoo Finance prices${calibration ? ` after ${ROUND_TRIP_COST_PCT}% costs` : ''}, and past results do not predict the next one.`} href={howItWorks('trackRecord')} />
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
