import { formatDay, monthsBetween, readGoal, type GoalPlan } from '@/lib/goal';
import { INFLATION_BESIDE_YEARS, LONGEST_RANGE_YEARS, reachedWith, spreadPlan, stretchCount, type GoalSpread, type MarketHistory, type PriceHistory, type RangePlan } from '@/lib/goal-range';

/**
 * The road to a goal as chart-goal-fan-v3.html draws it: every past stretch as long as the goal is away, replayed
 * from what the reader has now. Pure: no reads and no clock. It is what happened before, never what will happen,
 * so nothing here says chance, odds or likely.
 *
 * Only what is worked out leaves this file: the months of the market history may not be passed on.
 */

/** The most points a line is drawn with. A 30 year goal has 360 months, more than a phone has room for. */
const MOST_POINTS = 60;
/** The part of a long goal that can still be drawn ("See the first 10 years"). */
export const FIRST_YEARS = 10;

export interface RoadPoint {
  /** How far along the road, 0 to 1. */
  at: number;
  low: number;
  middle: number;
  high: number;
}

interface RoadFacts {
  /** The figure to reach, in `currency`. A goal set as a yearly rate is what that rate comes to. */
  goalAmount: number;
  monthlyAmount: number;
  currency: string;
  /** The day the road starts and the day it ends, as YYYY-MM-DD. */
  startDay: string;
  endDay: string;
  /** The first and last month of the history used, as YYYY-MM. */
  firstMonth: string;
  lastMonth: string;
  stretches: number;
  /** How many stretches of this length fit end to end, sharing no month. */
  separate: number;
}

export type GoalRoad =
  | ({
      status: 'ready';
      /** Only the first years of a goal too far away to draw whole: there is no count, because its date is not reached. */
      firstYears: boolean;
      months: number;
      points: RoadPoint[];
      reached: number;
      /** The same goal with more added each month, the reader's own amount first. */
      adding: { monthlyAmount: number; reached: number }[];
      /** Every figure is in today's money. False means plain dollars. */
      todaysMoney: boolean;
      /** The same count the other way round: in plain dollars, or in today's money. Null when prices were not to hand. */
      otherWay: { stretches: number; reached: number } | null;
      /** The day US prices were read, when any figure here uses them. */
      pricesReadOn: string | null;
    } & RoadFacts)
  | ({ status: 'too_few'; months: number; /** Stretches of FIRST_YEARS years. */ firstStretches: number } & RoadFacts)
  /** Nothing to draw, and why, one sentence a line. */
  | { status: 'nothing'; lines: string[]; /** The words of the one button that would put it right. */ button: string };

const CHANGE = 'Change your goal';

/** Two figures, so an amount to try reads as one a person would choose: 1.6 times 350 is 560. */
function tidy(value: number): number {
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(value)) - 1);
  return Math.round(value / unit) * unit;
}

/** The reader's own monthly amount and two larger ones. With none, the two are a share of what is still to go. */
export function amountsToTry(monthlyAmount: number, toGo: number, months: number): number[] {
  if (monthlyAmount > 0) return [monthlyAmount, Math.max(tidy(monthlyAmount * 1.6), monthlyAmount + 1), Math.max(tidy(monthlyAmount * 2.4), monthlyAmount + 2)];
  const even = toGo / months;
  if (!(even >= 4)) return [0];
  return [0, tidy(even / 4), tidy(even / 2)];
}

/** "7 years 6 months", "10 years", "1 year 1 month". */
export function lengthWords(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return [years ? `${years} ${years === 1 ? 'year' : 'years'}` : '', rest ? `${rest} ${rest === 1 ? 'month' : 'months'}` : ''].filter(Boolean).join(' ');
}

function thin(points: Extract<GoalSpread, { status: 'ready' }>['points']): RoadPoint[] {
  const last = points.length - 1;
  const every = Math.ceil(last / MOST_POINTS);
  return points
    .filter((_, i) => i % every === 0 || i === last)
    .map(({ month, low, middle, high }) => ({ at: month / last, low: Math.round(low), middle: Math.round(middle), high: Math.round(high) }));
}

/** `amountNow` is what the reader has today, in the plan's own currency. */
export function goalRoad(
  { plan, amountNow, today, firstYears = false }: { plan: GoalPlan; amountNow: number; today: string; firstYears?: boolean },
  history: MarketHistory,
  prices: PriceHistory | null,
): GoalRoad {
  const nothing = (button: string, ...lines: string[]): GoalRoad => ({ status: 'nothing', lines, button });
  if (plan.targetDate === null) return nothing('Add a date', 'Add a date to see the road to it.');
  const goalAmount = readGoal(plan).endAmount ?? (plan.kind === 'amount' ? plan.targetValue : null);
  const away = Math.round(monthsBetween(today, plan.targetDate));
  if (goalAmount === null) return nothing(CHANGE, 'This goal could not be read.');
  if (away <= 0) return nothing('Choose a later date', `The date you set, ${formatDay(plan.targetDate)}, has passed.`, 'Choose a later one to see the road to it.');
  if (away < 12) return nothing(CHANGE, 'Your goal is less than a year away.', 'The road is only drawn for a year or more.');
  if (amountNow <= 0 && plan.monthlyAddition <= 0) return nothing('Add a monthly amount', 'With nothing saved and nothing added each month, there is no road to draw.');

  const whole = away <= LONGEST_RANGE_YEARS * 12;
  const facts = { goalAmount, monthlyAmount: plan.monthlyAddition, currency: plan.currency, startDay: today, endDay: plan.targetDate };
  if (!whole && !firstYears) {
    return { status: 'too_few', months: away, firstStretches: stretchCount(history, FIRST_YEARS).stretches, ...facts, ...stretchCount(history, away / 12) };
  }

  const months = whole ? away : FIRST_YEARS * 12;
  const run: RangePlan = { startAmount: amountNow, monthlyAmount: plan.monthlyAddition, years: months / 12 };
  // From here on, rising prices change what the money buys enough that today's money leads.
  const long = months >= INFLATION_BESIDE_YEARS * 12;
  const real = prices && reachedWith(history, run, goalAmount, prices) ? prices : null;
  const main = (long && real) || undefined;
  const spread = spreadPlan(history, run, goalAmount, main);
  if (spread.status !== 'ready') return nothing(CHANGE, 'The road could not be worked out.');
  const { points, ...counted } = spread;
  const others = !whole ? [] : amountsToTry(plan.monthlyAddition, goalAmount - amountNow, months).slice(1);
  return {
    ...facts,
    ...counted,
    endDay: whole ? plan.targetDate : `${Number(today.slice(0, 4)) + FIRST_YEARS}${today.slice(4)}`,
    firstYears: !whole,
    months,
    points: thin(points),
    adding: [
      { monthlyAmount: plan.monthlyAddition, reached: counted.reached },
      ...others.map((monthlyAmount) => ({ monthlyAmount, reached: reachedWith(history, { ...run, monthlyAmount }, goalAmount, main)?.reached ?? 0 })),
    ],
    todaysMoney: Boolean(main),
    // Ten years counted against a goal further off would read as failing it.
    otherWay: real && whole ? reachedWith(history, run, goalAmount, main ? undefined : real) : null,
    pricesReadOn: real ? real.readOn : null,
  };
}
