import type { ReactNode } from 'react';
import { kitLabelClass, ListCard, SourceLine } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';
import { SplitBar } from '@/components/ScreenKitCharts';
import { MadeUpSwitch, YearlyFee } from '@/components/goal/MadeUpControls';
import { MadeUpFan, RunLine } from '@/components/goal/MadeUpFan';
import { Credit, FigureRow, NothingToDraw, WhyTwoCounts } from '@/components/goal/RoadViews';
import { formatWholeCurrency } from '@/lib/format';
import { formatDay, formatRate } from '@/lib/goal';
import { monthWords, roadScale, roundly } from '@/lib/goal-chart';
import { feeWords } from '@/lib/goal-fee';
import type { MadeUp } from '@/lib/goal-made-up';
import { HISTORY_CREDIT, PRICES_CREDIT } from '@/lib/goal-range';
import { writtenDay } from '@/lib/local-day';

type ReadyRange = Extract<MadeUp, { status: 'ready' }>;

const CARD = 'terminal-panel rounded-panel min-w-0';
const TITLE = 'px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink';
const count = (value: number) => value.toLocaleString('en-US');

function TheRange({ range, money }: { range: ReadyRange; money: (value: number) => string }) {
  const { low, middle, high } = range.points[range.points.length - 1]!;
  return (
    <section aria-label="A range of outcomes for your goal" className={CARD}>
      <div className="px-[16px] pt-[16px]"><MadeUpSwitch view="made-up" /></div>
      <div className="px-[16px] pb-[8px] pt-[12px]">
        <h2 className={kitLabelClass}>8 in 10 ended between</h2>
        <p data-range className="mt-[2px] text-title font-bold leading-[1.1] tracking-[-0.02em] tabular-nums text-ink">{money(low)} and {money(high)}</p>
        <p className="mt-[2px] text-body text-ink-2">{count(range.markets)} made-up markets: real years in new orders</p>
        <div className="mt-[2px] text-small text-ink-3">
          <p>{range.monthlyAmount > 0 ? `Adding ${formatWholeCurrency(range.monthlyAmount, range.currency)} a month.` : 'Adding nothing more.'}</p>
          {range.yearlyFeePct > 0 ? <p>Your {feeWords(range.yearlyFeePct)} yearly fee is taken off.</p> : null}
          <p>{range.todaysMoney ? "In today's money." : 'Not adjusted for rising prices.'}</p>
          <p>Not a promise.</p>
        </div>
      </div>
      <MadeUpFan range={range} />
      <ul className="px-[16px]">
        <FigureRow name="Bad run" second="1 in 10 ended lower" value={money(low)} />
        <FigureRow name="Middle" second="Half above, half below" value={money(middle)} />
        <FigureRow name="Good run" second="1 in 10 ended higher" value={money(high)} />
      </ul>
    </section>
  );
}

function AgainstGoal({ range }: { range: ReadyRange }) {
  const { reached, markets } = range;
  const of = (value: number) => `${count(value)} of ${count(markets)}`;
  const title = `Against your ${formatWholeCurrency(range.goalAmount, range.currency)}`;
  return (
    <section aria-label={title} className={CARD}>
      <h2 className={TITLE}>{title}</h2>
      <div className="px-[16px] py-[8px]">
        <SplitBar
          label={`${of(markets - reached)} fell short, ${of(reached)} reached it`}
          parts={[{ name: 'Fell short', share: markets - reached, tone: 'ink' }, { name: 'Reached it', share: reached, tone: 1 }]}
        />
      </div>
      <ul className="px-[16px]">
        <FigureRow name="Fell short" second="Made-up markets" value={of(markets - reached)} />
        <FigureRow name="Reached it" second="A count, not your odds" value={of(reached)} />
      </ul>
    </section>
  );
}

const Key = ({ name, line }: { name: string; line: string }) => (
  <li className="inline-flex min-h-[24px] items-center gap-[6px]"><span aria-hidden className={`w-[18px] shrink-0 ${line}`} />{name}</li>
);

/** Same size, same scale, bad first. No red or green: a made-up market is not a gain or a loss. */
function TwoRuns({ range, money }: { range: ReadyRange; money: (value: number) => string }) {
  const runs = [{ name: 'Bad run', run: range.badRun }, { name: 'Good run', run: range.goodRun }];
  const { top } = roadScale(Math.max(...runs.flatMap(({ run }) => run.points.flatMap(({ worth, putIn }) => [worth, putIn]))), range.goalAmount);
  return (
    <section aria-label="A bad run and a good run" className={CARD}>
      <h2 className={TITLE}>A bad run and a good run</h2>
      <div className="px-[16px] pb-[8px] text-small text-ink-3">
        <p>Two of the {count(range.markets)}.</p>
        <p>Same scale, one point a year.</p>
        <p>Worst fall, month to month.</p>
      </div>
      <div className="grid grid-cols-2 gap-[8px] px-[16px] pb-[12px]">
        {runs.map(({ name, run }) => {
          const end = run.points[run.points.length - 1]!;
          const fall = formatRate(run.worstFallPct);
          return (
            <div key={name} data-run={name} className="grid min-w-0 content-start gap-[6px] rounded-control border border-line p-[8px] text-small text-ink-3">
              <h3 className="font-semibold text-ink">{name}</h3>
              <RunLine run={run} top={top} goalAmount={range.goalAmount} label={`${name}: ended at ${money(end.worth)}, worst fall ${fall}`} />
              {[['Ended', money(end.worth)], ['Put in', money(end.putIn)], ['Worst fall', fall]].map(([words, figure]) => (
                <p key={words} className="flex flex-wrap items-center justify-between gap-x-[8px] gap-y-[2px]">{words} <b className="font-semibold tabular-nums text-ink">{figure}</b></p>
              ))}
            </div>
          );
        })}
      </div>
      <ul aria-label="Lines in the two pictures" className="flex flex-wrap gap-x-[12px] gap-y-[4px] px-[16px] pb-[12px] text-small text-ink-2">
        <Key name="Worth" line="border-t-2 border-series-1" />
        <Key name="Put in" line="border-t-2 border-ink-3" />
        <Key name="Your goal" line="border-t-2 border-dashed border-ink-3" />
      </ul>
    </section>
  );
}

function RestsOn({ range }: { range: ReadyRange }) {
  const { past, restsOn, yearlyFeePct } = range;
  return (
    <ListCard title="What this rests on" actions={<YearlyFee feePct={yearlyFeePct} />}>
      <FigureRow name="Shares grew" second={<>US shares since {restsOn.firstMonth.slice(0, 4)}, <Credit {...HISTORY_CREDIT} /></>} value={`${formatRate(past.yearlyGrowthPct)} a year`} />
      <FigureRow name="A usual year's distance from that" second={`${past.withinSwingPct} in 100 years were this close`} value={formatRate(past.yearlySwingPct)} />
      {past.yearlyPriceRisePct === null ? null : <FigureRow name="Prices rose" second={<Credit name={PRICES_CREDIT.name} href={PRICES_CREDIT.href} />} value={`${formatRate(past.yearlyPriceRisePct)} a year`} />}
      <FigureRow name="Fees" second={yearlyFeePct > 0 ? 'Yours, off growth each year' : 'None taken'} value={yearlyFeePct > 0 ? `${feeWords(yearlyFeePct)} a year` : '0%'} />
    </ListCard>
  );
}

function LeftOut({ range, names }: { range: ReadyRange; names: number }) {
  return (
    <ListCard title="What this leaves out">
      <FigureRow
        name={names > 0 ? `Your own ${count(names)} ${names === 1 ? 'name' : 'names'}` : 'A few names of your own'}
        second={<Sentences plain headline="This is a whole market." lines={['A few names can swing much further']} />}
      />
      <FigureRow name={`Years unlike any since ${range.restsOn.firstMonth.slice(0, 4)}`} second="It can only shuffle what has happened" />
      <FigureRow name="Tax and the dollar" second="Both would change every figure" />
      {range.yearlyFeePct > 0 ? null : <FigureRow name="Fees" second="Unless you add yours" />}
    </ListCard>
  );
}

/** goal-range-of-outcomes-v3.html: made-up markets run against the goal. One column on a phone, two on a laptop. */
export function MadeUpPage({ range, names, beside = null }: { range: Exclude<MadeUp, { status: 'unreadable' }>; /** How many companies the reader holds. */ names: number; /** Your months, where the road has them. */ beside?: ReactNode }) {
  if (range.status === 'nothing') return <><section className={CARD}><div className="px-[16px] pt-[16px]"><MadeUpSwitch view="made-up" /></div><NothingToDraw lines={range.lines} button={range.button} /></section>{beside}</>;
  const money = (value: number) => formatWholeCurrency(roundly(value), range.currency);
  const { pricesReadOn, separate, years } = range.restsOn;
  return (
    <>
      <div className="grid gap-[16px] lg:grid-cols-[3fr_2fr] lg:items-start">
        <div className="contents lg:grid lg:gap-[16px]">
          <div className="order-1 min-w-0 lg:order-none"><TheRange range={range} money={money} /></div>
          <div className="order-3 min-w-0 lg:order-none"><TwoRuns range={range} money={money} /></div>
          <div className="order-5 min-w-0 lg:order-none"><WhyTwoCounts separate={separate} years={years} fee={range.yearlyFeePct > 0} /></div>
        </div>
        <div className="contents lg:grid lg:gap-[16px]">
          <div className="order-4 min-w-0 lg:order-none"><RestsOn range={range} /></div>
          <div className="order-2 min-w-0 lg:order-none"><AgainstGoal range={range} /></div>
          <div className="order-6 min-w-0 lg:order-none"><LeftOut range={range} names={names} /></div>
          {beside ? <div className="order-7 min-w-0 lg:order-none">{beside}</div> : null}
        </div>
      </div>
      <SourceLine source={`Lyra's sums, ${formatDay(range.startDay)} · US shares to ${monthWords(range.restsOn.lastMonth)}`} />
      {/* The price index asks for its sentence and the day it was read wherever its figures are used. */}
      {pricesReadOn ? (
        <div className="px-[4px] text-small text-ink-3">
          <p>Prices read {writtenDay(pricesReadOn)}</p>
          <p>{PRICES_CREDIT.note}</p>
        </div>
      ) : null}
    </>
  );
}
