import type { ReactNode } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { Action, EmptyState, HeadlineFigure, ListCard, NOTICE_LINK, Notice, PlainRow, SourceLine } from '@/components/ScreenKit';
import { RoadFan } from '@/components/goal/GoalPlots';
import { monthWords, roundly } from '@/lib/goal-chart';
import { HISTORY_CREDIT, PRICES_CREDIT } from '@/lib/goal-range';
import { FIRST_YEARS, lengthWords, type GoalRoad } from '@/lib/goal-road';
import { formatWholeCurrency } from '@/lib/format';

/** The parts of Road to your goal (chart-goal-fan-v3.html), shared by Home's card and the Your goal page. */

type ReadyRoad = Extract<GoalRoad, { status: 'ready' }>;
export type DrawnRoad = Extract<GoalRoad, { status: 'ready' | 'too_few' }>;

const count = (value: number) => value.toLocaleString('en-US');
const some = (value: number, one: string, many: string) => `${count(value)} ${value === 1 ? one : many}`;
const addingWords = (road: DrawnRoad) => (road.monthlyAmount > 0 ? `adding ${formatWholeCurrency(road.monthlyAmount, road.currency)} a month` : 'adding nothing more');

/** The count that leads, and what it is a count of. The first years of a longer goal have no count: its date is not reached. */
export function RoadLead({ road }: { road: ReadyRoad }) {
  const money = (value: number) => formatWholeCurrency(value, road.currency);
  const [lead, words] = road.firstYears
    ? [{ label: `The first ${FIRST_YEARS} years`, value: some(road.stretches, 'stretch', 'stretches') }, `of ${FIRST_YEARS} years, ${addingWords(road)}`]
    : [{ label: `Would have reached ${money(road.goalAmount)}`, value: `${count(road.reached)} of ${count(road.stretches)}` }, `past stretches this long, ${addingWords(road)}`];
  return (
    <div className="px-[16px] pb-[8px] pt-[12px]">
      <HeadlineFigure {...lead} />
      <p className="mt-[2px] text-body text-ink-2">{words}</p>
      <p className="mt-[2px] text-small text-ink-3">The past replayed.</p>
      <p className="text-small text-ink-3">Not a promise.</p>
      {road.todaysMoney ? <p className="text-small text-ink-3">In today&apos;s money.</p> : null}
    </div>
  );
}

export const roadSource = (road: DrawnRoad): string => `US shares with dividends, ${monthWords(road.firstMonth)} to ${monthWords(road.lastMonth)}`;

export function RoadSource({ road }: { road: DrawnRoad }) {
  return <SourceLine source={roadSource(road)} />;
}

/** The drawing's row: a name with its line under it, and a 16px figure level with the pair. */
function FigureRow({ name, second, value }: { name: string; second?: string; value: string }) {
  return (
    <li className="flex min-h-[52px] items-center justify-between gap-3 border-b border-line py-1.5 last:border-b-0">
      <span className="min-w-0">
        <span className="block break-words text-body font-semibold text-ink">{name}</span>
        {second ? <span className="block text-xs text-ink-3">{second}</span> : null}
      </span>
      <span className="shrink-0 text-body font-semibold tabular-nums text-ink">{value}</span>
    </li>
  );
}

export function EndedRows({ road }: { road: ReadyRoad }) {
  const last = road.points[road.points.length - 1]!;
  const money = (value: number) => formatWholeCurrency(roundly(value), road.currency);
  return (
    <>
      <FigureRow name="Good run" second="1 in 10 ended above this" value={money(last.high)} />
      <FigureRow name="Middle" second="Half above, half below" value={money(last.middle)} />
      <FigureRow name="Bad run" second="1 in 10 ended below this" value={money(last.low)} />
    </>
  );
}

export function AddingMore({ road }: { road: ReadyRoad }) {
  if (road.firstYears || road.adding.length < 2) return null;
  return (
    <ListCard title="Adding more each month">
      {road.adding.map(({ monthlyAmount, reached }, i) => (
        <FigureRow key={monthlyAmount} name={monthlyAmount > 0 ? `${formatWholeCurrency(monthlyAmount, road.currency)} a month` : 'Nothing added'} second={i === 0 ? 'Now' : undefined} value={`${count(reached)} of ${count(road.stretches)}`} />
      ))}
    </ListCard>
  );
}

const Credit = ({ name, href }: { name: string; href: string }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className={NOTICE_LINK}>{name}</a>
);

export function DrawnFrom({ road, names }: { road: DrawnRoad; /** How many companies the reader holds. */ names: number }) {
  const long = road.status === 'ready' && road.todaysMoney;
  const other = road.status === 'ready' ? road.otherWay : null;
  return (
    <div>
      <ListCard title="What the range is drawn from">
        <PlainRow tall name={`${some(road.stretches, 'stretch', 'stretches')} of ${lengthWords(road.months)}`} second={`One starting each month since ${monthWords(road.firstMonth)}`} />
        <PlainRow tall name="They overlap" second={`So they are far fewer than ${count(road.stretches)} separate tries`} />
        <PlainRow
          tall
          name={names > 0 ? `The whole US market, not your ${some(names, 'name', 'names')}` : 'The whole US market, not the names you choose'}
          second={names === 1 ? 'One name can swing much further, up or down' : 'A few names can swing much further, up or down'}
        />
        {other ? (
          <PlainRow tall name={long ? 'Without allowing for rising prices' : 'Allowing for rising prices'} second={`${count(other.reached)} of ${count(other.stretches)} ${long ? 'reached it in plain dollars' : "reached it in today's money"}`} />
        ) : null}
        <PlainRow tall name="Tax, fees and the dollar are left out" second="They would change every figure here" />
      </ListCard>
      <div className="px-[4px] pt-[8px] text-small text-ink-3">
        <p>Market figures: <Credit {...HISTORY_CREDIT} /></p>
        {road.status === 'ready' && road.pricesReadOn ? (
          <>
            <p>Prices: <Credit name={PRICES_CREDIT.name} href={PRICES_CREDIT.href} /></p>
            <p>{PRICES_CREDIT.note}</p>
          </>
        ) : null}
      </div>
    </div>
  );
}

/** Longer than the history can say much about: how little there is, and the part that can be drawn. */
export function TooFew({ road }: { road: Extract<GoalRoad, { status: 'too_few' }> }) {
  const years = lengthWords(road.months);
  return (
    <section aria-label="Too few to draw a range" className="terminal-panel rounded-panel">
      <div className="px-[16px] pb-[8px] pt-[12px]">
        <HeadlineFigure label="Too few to draw a range" value={some(road.stretches, 'stretch', 'stretches')} />
        <p className="mt-[2px] text-body text-ink-2">of {years} since {road.firstMonth.slice(0, 4)}</p>
      </div>
      <p className="px-[16px] pb-[8px] text-sub text-ink-2">
        {road.separate > 0
          ? `They share most of the same years, so they are close to ${road.separate === 1 ? 'one try' : `${road.separate} tries`}, not ${count(road.stretches)}.`
          : 'The history is shorter than that, so there is nothing to replay.'}
      </p>
      <ul className="px-[16px]">
        <PlainRow tall chevron href="/goal?first=10" name={`See the first ${FIRST_YEARS} years`} second={some(road.firstStretches, 'stretch', 'stretches')} />
      </ul>
    </section>
  );
}

export function RoadFailed({ retry }: { retry: ReactNode }) {
  return (
    <div data-road-failed className="grid gap-[12px] p-[16px]">
      <Notice kind="trouble" headline="The market history did not load." lines={['Nothing is shown in its place.']} />
      {retry}
    </div>
  );
}

export function NoGoalYet({ line = 'Set a goal to see the road to it', button = 'Set a goal', href = '/goal/set', quiet = false }: { line?: string; button?: string; href?: string; /** Another button on the page already holds the gradient. */ quiet?: boolean }) {
  return <EmptyState icon={Plus} line={line} action={<Action href={href} quiet={quiet}>{button}</Action>} />;
}

/** A goal belongs to an account: Solo keeps none, and the sample is nobody's. */
export function NoAccountGoal({ solo }: { solo: boolean }) {
  return (
    <section className="terminal-panel rounded-panel">
      {solo ? <NoGoalYet line="Solo keeps no goal." button="Back to Home" href="/" quiet /> : <NoGoalYet line="Sign in to set a goal" button="Sign in" href="/auth/login" />}
    </section>
  );
}

/** Why there is no road, with the way to change the goal. */
export function NothingToDraw({ lines }: { lines: string[] }) {
  return (
    <div data-road-nothing className="grid gap-[4px] p-[16px]">
      <p className="text-body font-semibold text-ink">{lines[0]}</p>
      {lines.slice(1).map((line) => <p key={line} className="text-sub text-ink-2">{line}</p>)}
      <p className="text-sub"><Link href="/goal/set" className={NOTICE_LINK}>Change your goal</Link></p>
    </div>
  );
}

/** The count and its picture, as Home's card and the laptop page show them together. */
export function RoadPicture({ road, tall }: { road: ReadyRoad; tall?: boolean }) {
  return (
    <>
      <RoadLead road={road} />
      <RoadFan road={road} tall={tall} />
    </>
  );
}
