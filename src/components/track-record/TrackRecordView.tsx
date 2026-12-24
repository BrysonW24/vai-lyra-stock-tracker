'use client';

import { ChartPie, Clock, List } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Action, EmptyState, HeadlineFigure, ListCard, Notice, PlainRow, SourceLine } from '@/components/ScreenKit';
import { OpeningRow, PageHeader } from '@/components/ScreenKitForms';
import { DataMark } from '@/components/phone/DataLabel';
import { ShareButton } from '@/components/native/ShareButton';
import { howItWorks } from '@/lib/how-it-works-links';
import { MEANINGFUL_EDGE_PCT, NEW_SETUP_AFTER_DAYS, ROUND_TRIP_COST_PCT, verdictWords, type PassMark, type ScoreTest, type YardstickComparison } from '@/lib/score-test';
import { SignalList } from './SignalList';
import {
  type TrackRecord,
  type HorizonStat,
  formatPct,
  dateWithAge,
  dayWords,
  daysSince,
  MIN_SAMPLE_FOR_CONFIDENCE,
} from '@/lib/track-record';

interface TrackRecordResponse extends TrackRecord {
  ok: boolean;
  demo?: boolean;
  window: { from: string; to: string } | null;
  /** Left out of replies cached before the test existed. */
  scoreTest?: ScoreTest | null;
}

/** The page's name: the one the menu opens it by (the 21 Dec titles ruling), not the drawing's "Track Record". */
const TITLE = 'How past signals did';

const STATUS_LABEL: Record<string, string> = {
  strong_setup: 'Strong setup',
  watchlist_setup: 'Watchlist setup',
};

/** A count with thousands separators: 12688 reads as 12,688. */
export const withCommas = (n: number): string => n.toLocaleString('en-US');

const signals = (n: number): string => `${withCommas(n)} signal${n === 1 ? '' : 's'}`;

/**
 * When the Strong tier's 20-day average is not above the Watchlist tier's, say so in plain words:
 * the word "Strong" is a score band, not a measured promise of better returns (row 433, V4-062).
 * Returns null when both are not measured or Strong does beat Watchlist.
 */
export function tierComparisonLines(groups: Array<{ signalStatus: string; horizons: HorizonStat[] }>): [string, string] | null {
  const avg = (status: string) => groups.find((g) => g.signalStatus === status)?.horizons.find((h) => h.horizon === '20d');
  const strong = avg('strong_setup');
  const watch = avg('watchlist_setup');
  // Two averages are compared only when each rests on enough results to read.
  if (!strong || !watch || strong.n < MIN_SAMPLE_FOR_CONFIDENCE || watch.n < MIN_SAMPLE_FOR_CONFIDENCE || strong.avgReturnPct === null || watch.avgReturnPct === null) return null;
  if (strong.avgReturnPct > watch.avgReturnPct) return null;
  return [
    `So far the Strong tier has not done better than the Watchlist tier over 20 days (average ${formatPct(strong.avgReturnPct)} against ${formatPct(watch.avgReturnPct)}).`,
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
 * One holding period as the drawing's row: how long, how many signals it rests on, the win rate and its
 * bar. No rate where no signal has got that far, and none under the same minimum a group needs: two
 * results must never read as 100%. `full` adds the average and middle return, under By score band.
 */
function HorizonRow({ stat, full = false }: { stat: HorizonStat; full?: boolean }) {
  const days = Number(stat.horizon.replace('d', ''));
  const name = `${days} day${days === 1 ? '' : 's'}`;
  if (stat.n === 0) return <PlainRow name={name} second="Not measured yet" />;
  if (stat.n < MIN_SAMPLE_FOR_CONFIDENCE || stat.winRatePct === null) {
    return <PlainRow name={name} second={`${signals(stat.n)}, too few to read yet`} />;
  }
  const second = full
    ? `${signals(stat.n)} · average ${formatPct(stat.avgReturnPct)} · middle ${formatPct(stat.medianReturnPct)}`
    : signals(stat.n);
  // The rate and its bar stay neutral: tinting a rate by the sign of its average once painted a sub-50%
  // rate green (2026-08-11 audit).
  return <PlainRow name={name} value={`${stat.winRatePct.toFixed(0)}%`} second={second} progress={stat.winRatePct / 100} />;
}

/** One yardstick's row: the gap between setups and holding after costs, then both averages and what they rest on. */
function YardstickRow({ name, result }: { name: string; result: YardstickComparison | null }) {
  if (!result) return <PlainRow name={name} second="Not measured yet" />;
  if (result.n < MIN_SAMPLE_FOR_CONFIDENCE) return <PlainRow name={name} second={`${withCommas(result.n)} setup${result.n === 1 ? '' : 's'}, too few to read yet`} />;
  // No colour on the gap: whether it is more than luck is the verdict's to say.
  return (
    <PlainRow
      name={name}
      value={formatPct(result.differencePct)}
      second={`${withCommas(result.n)} setups ${formatPct(result.setupPct)} less costs · holding ${formatPct(result.yardstickPct)}`}
    />
  );
}

/** Strong setups, each stock counted once in a four-week stretch, against holding over the same 20 days. */
export function AgainstTheMarket({ test, today = new Date().toISOString().slice(0, 10) }: { test: ScoreTest; today?: string }) {
  const month = test.bands.find((band) => band.signalStatus === 'strong_setup')?.horizons.find((row) => row.horizon === '20d');
  // Nothing has a yardstick yet: say nothing rather than draw an empty comparison.
  if (!month || (!month.scan && !month.index)) return null;
  const words = [
    month.scan ? verdictWords(month.scan.verdict, 'the average stock Lyra scans') : null,
    month.index ? verdictWords(month.index.verdict, 'a Nasdaq-100 fund') : null,
    // Ahead of the fund alone is not the score's doing when any scanned stock was.
    test.listBeatFund ? 'The average scanned stock beat the fund too, so that lead comes from the list, not the score.' : null,
    // The counting changed after some results had been seen, so the first count's gaps always stand beside these.
    firstCountWords(test),
  ].filter((line): line is string => line !== null);
  const facts = [
    // A reply cached before the counting changed is still counted the first way.
    ...(test.firstCounting
      ? [
          'Each stock counts once in each four-week stretch.',
          `The test first counted a stock again once it had been out of the band for ${NEW_SETUP_AFTER_DAYS} days.`,
          'That changed on 24 Dec 2026, after some results had been seen.',
        ]
      : [`Each setup counts once, until its stock has been out of the band for ${NEW_SETUP_AFTER_DAYS} days.`]),
    ...(test.basis === 'hourly' ? ['The scores tested here come from hourly prices.', 'The score on your screens comes from daily prices.'] : []),
    `${ROUND_TRIP_COST_PCT}% comes off for trading costs.`,
    'To pass, Strong setups must beat both, in rising and in falling markets.',
  ];
  // How much the result can be trusted yet, worked out from how far setups scatter. A reply cached before the
  // test named what it waits on carries none, and a day already gone is not a promise.
  const waiting = test.waitingOn ?? null;
  if (waiting) {
    const against = waiting.yardstick === 'scan' ? 'the average scanned stock' : 'the fund';
    facts.push(`Against ${against}, the history so far could only show a gap of about ${waiting.detectablePct.toFixed(1)} points.`);
    if (waiting.enoughFrom > today) {
      facts.push(`A gap of ${MEANINGFUL_EDGE_PCT} point would show from about ${dayWords(waiting.enoughFrom)}.`, 'If no clear gap shows by then, the score does not pass.');
    }
  }
  return (
    <>
      <ListCard title="Against the market after 20 days">
        <YardstickRow name="Average scanned stock" result={month.scan} />
        <YardstickRow name="Nasdaq-100 fund" result={month.index} />
      </ListCard>
      <Notice headline={PASS_WORDS[test.passMark]} lines={words} facts={facts} />
    </>
  );
}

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

const PASS_WORDS: Record<PassMark, string> = {
  passed: 'The score passes its market test.',
  not_passed: 'The score does not pass its market test yet.',
  too_early: 'There is not enough history yet to say whether the score passes.',
};

const STALE_RECORD_DAYS = 14;

export function TrackRecordView() {
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<TrackRecordResponse | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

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
      .catch(() => alive && setState('error'));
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

  return (
    <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
      <PageHeader title={TITLE} />

      {state === 'loading' && (
        <p role="status" className="terminal-panel rounded-panel p-4 text-sub text-ink-3">
          Measuring the record...
        </p>
      )}

      {state === 'error' && (
        <>
          <Notice kind="trouble" headline="Could not load the track record." lines={['Wait a moment and try again.']} />
          <Action quiet wide onClick={() => { setState('loading'); setAttempt((value) => value + 1); }}>Try again</Action>
        </>
      )}

      {state === 'ready' && data && !measured && (
        <>
          <section aria-label="Not measured yet" className="terminal-panel rounded-panel">
            <EmptyState icon={Clock} line="Not measured yet." second="Lyra shows a figure once enough signals have run their course." />
          </section>
          <SourceLine words={data.demo ? 'Solo has no outcome history connected.' : 'Lyra never shows a rate it has not measured.'} href={howItWorks('trackRecord')} />
        </>
      )}

      {measured && (
        <>
          {data.window && daysSince(data.window.to) >= STALE_RECORD_DAYS && (
            <Notice kind="caution" headline={`The newest signal in this record is from ${dateWithAge(data.window.to)}.`} lines={['It is not current.']} />
          )}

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

          {/* Whose rows they are, so the heading says it when the figure above is not shown (under 20). */}
          {strong && (
            <ListCard title="Strong setups by how long you wait">
              {strong.horizons.map((stat) => (
                <HorizonRow key={stat.horizon} stat={stat} />
              ))}
            </ListCard>
          )}

          {!data.demo && data.scoreTest ? <AgainstTheMarket test={data.scoreTest} /> : null}

          <ListCard>
            <OpeningRow name="By score band" icon={ChartPie} chevron="right">
              <div className="grid gap-[12px]">
                {/* How many signals the record holds and the days they span. totalOutcomes counts every
                    stored row, measured or not, so it is "recorded"; each figure states its own count. */}
                <p className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
                  {data.demo ? <DataMark kind="sample" /> : null}
                  <span>
                    {withCommas(data.totalOutcomes)} signals recorded{data.window ? `, ${dayWords(data.window.from)} to ${dayWords(data.window.to)}` : ''}.
                  </span>
                </p>
                {tier ? <Notice kind="caution" headline={tier[0]} lines={[tier[1]]} /> : null}
                {data.groups.map((group) => {
                  const label = statusLabel(group.signalStatus);
                  const thin = group.totalRows < MIN_SAMPLE_FOR_CONFIDENCE;
                  return (
                    <section key={group.signalStatus} aria-label={label}>
                      <h3 className="flex items-baseline justify-between gap-3 text-sub font-semibold text-ink">
                        <span>{label}</span>
                        <span className="shrink-0 text-xs font-normal text-ink-3">
                          {signals(group.totalRows)}
                          {thin ? ' · still measuring' : ''}
                        </span>
                      </h3>
                      {group.newest ? <p className="mt-0.5 text-xs text-ink-3">Newest signal counted here: {dateWithAge(group.newest)}.</p> : null}
                      {thin ? (
                        <div className="mt-1 text-sub text-ink-2">
                          <p>Below {MIN_SAMPLE_FOR_CONFIDENCE} measured signals, too few to read as a rate yet.</p>
                          <p>Lyra shows the count and no rate.</p>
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
              <OpeningRow name="Every signal and what happened" icon={List} chevron="right">
                <SignalList recorded={data.totalOutcomes} bandName={statusLabel} />
              </OpeningRow>
            )}
          </ListCard>

          {/* Drawn on every screen: where there is no share sheet, it copies the link. */}
          <ShareButton
            variant="wide"
            copyWithoutSheet
            title="Lyra - measured signal track record"
            text="How Lyra's signals have actually resolved - real labelled outcomes, not a backtest."
            url="/track-record"
          />
          <SourceLine words="Counted by code from closing prices. Past results do not predict the next one." href={howItWorks('trackRecord')} />
        </>
      )}
    </div>
  );
}
