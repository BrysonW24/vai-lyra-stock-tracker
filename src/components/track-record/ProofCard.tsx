'use client';

import { Clock, List } from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import { Action, EmptyState, HeadlineFigure, ListCard, Notice, PlainRow } from '@/components/ScreenKit';
import { MARKET_DAY_ZONE } from '@/lib/calendar';
import { roundsToNothing } from '@/lib/format';
import { localDayIso } from '@/lib/local-day';
import { exchangeOf } from '@/lib/market-calendar';
import { wholeMoneyNamed } from '@/lib/money-named';
import type { FinishedIdea, PicksProof, RunningIdea } from '@/lib/picks-proof';
import type { PassMark, ScoreTest } from '@/lib/score-test';
import { RECORD_NOT_PROMISE, strongMonth } from '@/lib/score-verdict';
import { MIN_SAMPLE_FOR_CONFIDENCE, formatPct } from '@/lib/track-record';

/**
 * Every Strong idea, against the fund: track-record-proof-v3.html, under the verdict on a phone and beside it on a
 * laptop. The sums are src/lib/picks-proof.ts's own; nothing is counted here.
 *
 * WHAT IT MAY SAY. While `mayClaim` is false no words here say the picks beat the fund, whatever the bars show. Under
 * 20 finished ideas there are bars and counts and no amount of money.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const withCommas = (n: number): string => n.toLocaleString('en-US');
export const ideasWords = (n: number): string => `${withCommas(n)} idea${n === 1 ? '' : 's'}`;

/** "24 Aug", or "24 Aug 2026" where the year has to be said. */
export function shortDay(day: string, withYear = false): string {
  const [year, month, date] = day.split('-').map(Number);
  return `${date} ${MONTHS[month - 1]}${withYear ? ` ${year}` : ''}`;
}

/** An idea's last trading day has gone by on its own exchange, and its result is not saved yet. */
export function resultDue(idea: RunningIdea, now: Date): boolean {
  return idea.endsOn !== null && localDayIso(now, exchangeOf(idea.symbol) === 'ASX' ? MARKET_DAY_ZONE.au : MARKET_DAY_ZONE.us) > idea.endsOn;
}

export const notComparable = (proof: PicksProof): number => proof.noPrice.length + proof.noResult.length + proof.noFund.length + proof.notItsOwn.length;

/** Said when the first way of counting gave another verdict, in the same breath as this one. */
const FIRST_COUNTED: Record<PassMark, string> = {
  passed: 'As setups were first counted, it passed.',
  not_passed: 'As setups were first counted, it did not pass.',
  too_early: 'As setups were first counted, it was too early to say.',
};

/** The card's answer: two or three words, then one sentence to a line. */
export function proofWords(proof: PicksProof): { big: string; say: string[] } {
  if (proof.few) return { big: 'Not proven yet', say: ['Too few ideas to average.'] };
  const first = proof.firstMark && proof.firstMark !== proof.mark ? [FIRST_COUNTED[proof.firstMark]] : [];
  if (proof.mayClaim) return { big: 'Passed so far', say: [...first, RECORD_NOT_PROMISE] };
  if (proof.mark === 'not_passed') return { big: 'Not proven', say: ['The Strong list has not passed its market test.', ...first] };
  return { big: 'Not proven yet', say: ['The market test has no answer yet.', ...first, 'The result so far can still be luck.'] };
}

/**
 * Said whenever Strong setups are behind the average scanned stock, so a lead over the fund is never read alone. The
 * gap is the market test's own, as the row beside this card prints it. Null when they are not behind, or on too few.
 */
export function behindAverageWords(test: ScoreTest | null | undefined): string | null {
  const scan = test ? strongMonth(test)?.scan : null;
  if (!scan || scan.n < MIN_SAMPLE_FOR_CONFIDENCE || scan.differencePct >= 0 || roundsToNothing(scan.differencePct)) return null;
  return `They are ${Math.abs(scan.differencePct).toFixed(1)} points behind the average scanned stock.`;
}

/** A bar reaches its full height at this many points either way. The pressed label gives the true figure. */
const TALLEST = 30;
/** The most bars one picture can hold on a phone. */
export const BARS_SHOWN = 400;
/** Fewer than this keep one bar's width, so a handful does not look like a full history. */
const FEWEST_SLOTS = 28;
const downAt = (points: number): number => 50 - (Math.max(-TALLEST, Math.min(TALLEST, points)) / TALLEST) * 46;
const SCALE = [[20, '+20 pts'], [0, 'The fund'], [-20, '-20 pts']] as const;

/** One bar for each finished idea, in date order: up and green ahead of the fund, down and red behind it. */
function IdeaBars({ proof }: { proof: PicksProof }) {
  const [picked, setPicked] = useState<number | null>(null);
  const bars: FinishedIdea[] = proof.finished.slice(0, BARS_SHOWN).reverse();
  const slot = 100 / Math.max(bars.length, FEWEST_SLOTS);
  const width = slot * (bars.length < 200 ? 0.72 : 1);
  const [first, middle, last] = [bars[0], bars[Math.floor(bars.length / 2)], bars[bars.length - 1]].map((idea) => idea.day);
  const years = first.slice(0, 4) !== last.slice(0, 4);
  const pick = (event: MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width === 0) return;
    const at = Math.floor((((event.clientX - box.left) / box.width) * 100) / slot);
    setPicked(at >= 0 && at < bars.length ? at : null);
  };
  const open = picked === null ? null : bars[picked];
  const left = picked === null ? 0 : Math.min(100, (picked + 0.4) * slot);
  const down = open ? downAt(open.pickPct - open.fundPct) : 50;
  return (
    <>
      <div className="mt-[16px] pb-[24px] pr-[64px]">
        {/* No bar is a stop for the keyboard: the list one tap down says every idea in words. */}
        <div
          role="img"
          aria-label={`${ideasWords(proof.compared)} in date order. ${withCommas(proof.beatFund)} finished ahead of the fund, ${withCommas(proof.compared - proof.beatFund)} behind.`}
          onClick={pick}
          onPointerMove={(event) => { if (event.pointerType === 'mouse') pick(event); }}
          onPointerLeave={(event) => { if (event.pointerType === 'mouse') setPicked(null); }}
          className="relative h-[168px] xl:h-[260px]"
        >
          <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
            {[20, -20].map((mark) => <line key={mark} x1="0" x2="100" y1={downAt(mark)} y2={downAt(mark)} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
            {bars.map((idea, i) => {
              const gap = idea.pickPct - idea.fundPct;
              const end = downAt(gap);
              return <rect key={`${idea.symbol}-${idea.day}-${i}`} data-idea={gap > 0 ? 'ahead' : 'behind'} x={i * slot} y={Math.min(50, end)} width={width} height={Math.max(Math.abs(end - 50), 0.5)} className={gap > 0 ? 'fill-positive' : 'fill-negative'} />;
            })}
            <line x1="0" x2="100" y1="50" y2="50" className="stroke-ink" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          </svg>
          {SCALE.map(([mark, words]) => (
            <span key={mark} aria-hidden className="absolute left-full -translate-y-1/2 whitespace-nowrap pl-[8px] text-small tabular-nums text-ink-3" style={{ top: `${downAt(mark)}%` }}>{words}</span>
          ))}
          <span aria-hidden data-idea-days className="absolute inset-x-0 top-full mt-[6px] flex justify-between whitespace-nowrap text-small text-ink-3">
            {bars.length < FEWEST_SLOTS ? (
              <span>{first === last ? shortDay(first) : `${shortDay(first, years)} to ${shortDay(last, years)}`}</span>
            ) : (
              <>
                <span>{shortDay(first, years)}</span>
                <span className="max-[374px]:hidden">{shortDay(middle, years)}</span>
                <span>{shortDay(last, years)}</span>
              </>
            )}
          </span>
          {open ? (
            // Under the bar's end in the top half and over it in the lower half; the room each side keeps it inside the plot.
            <span aria-hidden data-idea-label className="pointer-events-none absolute inset-x-0 z-20 flex" style={down < 50 ? { top: `calc(${down}% + 8px)` } : { bottom: `calc(${100 - down}% + 8px)` }}>
              <span className="basis-0" style={{ flexGrow: left }} />
              <span className="max-w-full flex-none rounded-control bg-ink px-[8px] py-[4px] text-small tabular-nums text-panel">
                <b className="block font-semibold">{`${open.symbol}, ${shortDay(open.day, years)}`}</b>
                <span className="block">{`${formatPct(open.pickPct)}, fund ${formatPct(open.fundPct)}`}</span>
              </span>
              <span className="basis-0" style={{ flexGrow: 100 - left }} />
            </span>
          ) : null}
        </div>
      </div>
      {proof.compared > bars.length ? <p className="pb-[4px] text-xs text-ink-3">{`Latest ${withCommas(bars.length)} of ${ideasWords(proof.compared)}`}</p> : null}
      <ul aria-label="What the bars show" className="flex flex-wrap gap-x-[12px] gap-y-[4px] pb-[12px] text-small text-ink-2">
        {([['Ahead of the fund', proof.beatFund, 'bg-positive'], ['Behind it', proof.compared - proof.beatFund, 'bg-negative']] as const).map(([name, count, colour]) => (
          <li key={name} className="inline-flex min-h-[24px] items-center gap-[6px]">
            <span aria-hidden className={`h-[10px] w-[10px] shrink-0 rounded-full ${colour}`} />
            {name} <b className="font-semibold tabular-nums text-ink">{withCommas(count)}</b>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Where every idea stands, on the row that opens them all. Without the flags themselves it does not say "all". */
function AllIdeasRow({ proof, onOpen }: { proof: PicksProof; onOpen: () => void }) {
  const left = notComparable(proof);
  const counts = `${withCommas(proof.compared)} finished, ${withCommas(proof.waiting)} waiting${left ? `, ${withCommas(left)} not comparable` : ''}`;
  return (
    <PlainRow
      name={`${proof.raisedChecked ? 'All ' : ''}${ideasWords(proof.ideas)}`}
      second={proof.raisedChecked ? counts : `${counts}, and ideas with no saved result are missing`}
      icon={List}
      group="practice"
      chevron
      onClick={onOpen}
    />
  );
}

/** What is running while nothing has finished: how many, and when the first ends. */
function runningWords({ running }: PicksProof, now: Date): string | undefined {
  if (running.length === 0) return undefined;
  if (running.some((idea) => resultDue(idea, now))) return `${withCommas(running.length)} waiting for a result`;
  const are = `${withCommas(running.length)} ${running.length === 1 ? 'is' : 'are'} running`;
  const ends = running.flatMap((idea) => idea.endsOn ?? []).sort()[0];
  return ends ? `${are}, and the first ends ${shortDay(ends)}` : are;
}

/** What the average leaves out can move it either way. Null when it leaves out nothing. */
function leftOutWords(proof: PicksProof): string | null {
  const left = notComparable(proof);
  if (left === 0 && proof.raisedChecked) return null;
  return `Leaving out ${left ? `the ${withCommas(left)} not comparable` : 'ideas with no saved result'} could make this average look better or worse.`;
}

/** `onOpen` opens every idea one by one (`ProofIdeas`). `test` is the market test, for how they stand against the average scanned stock. */
export function ProofCard({ proof, test, onOpen, now = new Date() }: { proof: PicksProof; test?: ScoreTest | null; onOpen: () => void; now?: Date }) {
  const label = `${proof.raisedChecked ? 'Every Strong idea' : 'Strong ideas'}, against the fund`;
  if (proof.compared === 0) {
    return (
      <ListCard label={label}>
        <li className="border-b border-line last:border-b-0"><EmptyState icon={Clock} group="practice" line="No idea has finished yet" second={runningWords(proof, now)} /></li>
        {proof.ideas > proof.waiting || !proof.raisedChecked ? <AllIdeasRow proof={proof} onOpen={onOpen} /> : null}
      </ListCard>
    );
  }
  const { big, say } = proofWords(proof);
  const behind = proof.few ? null : behindAverageWords(test);
  const leftOut = leftOutWords(proof);
  return (
    <ListCard label={label}>
      <li className="border-b border-line pt-[12px]">
        <HeadlineFigure label={label} value={big} />
        {say.map((line) => <p key={line} className="mt-[2px] text-sub text-ink-2">{line}</p>)}
        {behind ? <p data-behind-average className="mt-[2px] text-sub text-ink-2">{behind}</p> : null}
        <IdeaBars proof={proof} />
      </li>
      {/* Averages, never the totals: ideas overlap, so no one put the sum of them in. */}
      {proof.money && !proof.few ? (
        <>
          <PlainRow tall strong name="US$1,000 in each idea" second="Average after 20 trading days and costs" value={wholeMoneyNamed(proof.money.picks / proof.compared, 'USD')} />
          <PlainRow tall strong name="In the Nasdaq-100 fund" second="QQQ, same days, while Home uses the S&P 500" value={wholeMoneyNamed(proof.money.fund / proof.compared, 'USD')} />
          {leftOut ? <li data-left-out className="border-b border-line py-[12px] text-xs text-ink-3">{leftOut}</li> : null}
        </>
      ) : null}
      <AllIdeasRow proof={proof} onOpen={onOpen} />
    </ListCard>
  );
}

/** The ideas could not be read. The verdict above and the rows below stay as they are. */
export function ProofFailed({ onRetry, trying }: { onRetry: () => void; trying: boolean }) {
  return (
    <div className="grid gap-[12px]">
      <Notice kind="trouble" headline="Could not load the ideas" />
      <Action quiet wide onClick={() => { if (!trying) onRetry(); }}>{trying ? 'Loading...' : 'Try again'}</Action>
    </div>
  );
}
