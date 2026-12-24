import { formatWholeCurrency } from '@/lib/format';

/**
 * How far the road to a goal has spread before: real past months of the US share market, replayed over a plan.
 * Pure: no reads, no clock. It says what happened, never what will happen, and never gives odds.
 *
 * A stretch is the plan's length in months. One starts in every month the history can hold a whole one, so none
 * is picked. Stretches overlap, so how many were replayed says little: only `separate`, the number that fit end
 * to end without sharing a month, is given out.
 */

/** The shortest and longest plan this answers for, in months. */
export const SHORTEST_RANGE_MONTHS = 12;
export const LONGEST_RANGE_MONTHS = 360;
/** One try is not a range. */
export const LEAST_SEPARATE = 2;

/** Who made the history, shown wherever a range is. */
export const HISTORY_CREDIT = {
  name: "Kenneth R. French's data library",
  href: 'https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/data_library.html',
};

/** The US share market month by month, dividends included. Read on the server only: see us-market-history.ts. */
export interface MarketHistory {
  /** The month of the first move, as YYYY-MM. */
  firstMonth: string;
  /** What each month multiplied money by, oldest first: 1.02 is a rise of 2%. No month is missing. */
  moves: number[];
}

export interface RangePlan {
  startAmount: number;
  /** Added at the end of each month, after that month's move. */
  monthlyAddition: number;
  /** Whole months, from SHORTEST_RANGE_MONTHS to LONGEST_RANGE_MONTHS. */
  months: number;
  /** The amount to reach, or null when the plan has none. */
  target: number | null;
}

/**
 * Where the stretches stood after this many months. `worst` and `best` are the lowest and highest any stood
 * at, 1 in 10 stood below `low`, half below `middle`, and 1 in 10 above `high`.
 */
export interface RangePoint {
  month: number;
  worst: number;
  low: number;
  middle: number;
  high: number;
  best: number;
}

interface Drawn {
  /** How many stretches of this length fit end to end, sharing no month. */
  separate: number;
  /** The first and last month of the history, as YYYY-MM. */
  firstMonth: string;
  lastMonth: string;
}

export type GoalRange =
  | ({
      status: 'ready';
      points: RangePoint[];
      /** The months the stretches that ended lowest and highest began. */
      worstBegan: string;
      bestBegan: string;
      /** How many in 10 stretches ended at the target or more, rounded. Null when there is no target. */
      reachedInTen: number | null;
    } & Drawn)
  | ({ status: 'only_one' } & Drawn)
  | ({ status: 'too_short' } & Drawn)
  | { status: 'unreadable' };

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** The month `later` months on from one written YYYY-MM. */
function monthAfter(month: string, later: number): string {
  const number = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + later;
  return `${String(Math.floor(number / 12)).padStart(4, '0')}-${String((number % 12) + 1).padStart(2, '0')}`;
}

/** The value `share` of the way through a sorted list, between the two nearest when it falls between them. */
function at(sorted: number[], share: number): number {
  const place = (sorted.length - 1) * share;
  const below = Math.floor(place);
  const above = Math.min(below + 1, sorted.length - 1);
  return sorted[below]! + (sorted[above]! - sorted[below]!) * (place - below);
}

const cents = (value: number) => Math.round(value * 100) / 100;
const isMoney = (value: number) => Number.isFinite(value) && value >= 0;

/** Replays every past stretch of the plan's length over the plan, each month in the order it happened. */
export function replayPlan(history: MarketHistory, plan: RangePlan): GoalRange {
  const { startAmount, monthlyAddition, months, target } = plan;
  const { firstMonth, moves } = history;
  if (!isMoney(startAmount) || !isMoney(monthlyAddition) || startAmount + monthlyAddition === 0) return { status: 'unreadable' };
  if (!Number.isInteger(months) || months < SHORTEST_RANGE_MONTHS || months > LONGEST_RANGE_MONTHS) return { status: 'unreadable' };
  if (target !== null && !(Number.isFinite(target) && target > 0)) return { status: 'unreadable' };
  if (!MONTH.test(firstMonth) || moves.length === 0 || !moves.every((move) => Number.isFinite(move) && move > 0)) return { status: 'unreadable' };

  const separate = Math.floor(moves.length / months);
  const drawn: Drawn = { separate, firstMonth, lastMonth: monthAfter(firstMonth, moves.length - 1) };
  if (separate === 0) return { status: 'too_short', ...drawn };
  if (separate < LEAST_SEPARATE) return { status: 'only_one', ...drawn };

  const standing = new Array<number>(moves.length - months + 1).fill(startAmount);
  const points: RangePoint[] = [{ month: 0, worst: startAmount, low: startAmount, middle: startAmount, high: startAmount, best: startAmount }];
  for (let month = 1; month <= months; month += 1) {
    for (let s = 0; s < standing.length; s += 1) standing[s] = standing[s]! * moves[s + month - 1]! + monthlyAddition;
    const sorted = [...standing].sort((a, b) => a - b);
    points.push({
      month,
      worst: cents(sorted[0]!),
      low: cents(at(sorted, 0.1)),
      middle: cents(at(sorted, 0.5)),
      high: cents(at(sorted, 0.9)),
      best: cents(sorted[sorted.length - 1]!),
    });
  }
  const began = (ended: number) => monthAfter(firstMonth, standing.indexOf(ended));
  const reached = target === null ? null : standing.filter((ended) => cents(ended) >= cents(target)).length / standing.length;
  return {
    status: 'ready',
    points,
    worstBegan: began(standing.reduce((a, b) => Math.min(a, b))),
    bestBegan: began(standing.reduce((a, b) => Math.max(a, b))),
    reachedInTen: reached === null ? null : Math.round(reached * 10),
    ...drawn,
  };
}

const NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = (month: string) => `${NAMES[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;

/** "20-year stretch", or "stretch of 7 years 6 months". */
function stretchName(months: number, many: boolean): string {
  const word = many ? 'stretches' : 'stretch';
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (rest === 0) return `${years}-year ${word}`;
  return `${word} of ${years} ${years === 1 ? 'year' : 'years'} ${rest} ${rest === 1 ? 'month' : 'months'}`;
}

/** The ends of the scale are never "all" or "none": a past that never failed is not a promise. */
function inTen(tenths: number): string {
  if (tenths >= 10) return 'More than 9 in 10';
  if (tenths <= 0) return 'Fewer than 1 in 10';
  return `About ${tenths} in 10`;
}

export interface RangeWords {
  /** Beside the range. */
  lead: string[];
  /** One tap down: what the range is drawn from and what it leaves out. */
  about: string[];
}

/** The range in plain words, each line a whole sentence. Amounts are in the plan's own currency. */
export function rangeWords(plan: RangePlan, planCurrency: string, range: GoalRange): RangeWords {
  if (range.status === 'unreadable') return { lead: ['The past range could not be worked out.'], about: [] };
  const since = range.firstMonth.slice(0, 4);
  if (range.status === 'too_short') return { lead: [`US market history here starts in ${since}, so it holds no ${stretchName(plan.months, false)}.`], about: [] };
  if (range.status === 'only_one') return { lead: [`Only one separate ${stretchName(plan.months, false)} to go on, so there's no range to draw.`], about: [] };

  const money = (value: number) => formatWholeCurrency(value, planCurrency);
  const end = range.points[range.points.length - 1]!;
  const lead: string[] = [];
  if (range.reachedInTen !== null && plan.target !== null) lead.push(`${inTen(range.reachedInTen)} of these stretches ended at ${money(plan.target)} or more.`);
  lead.push(
    `The worst began in ${monthName(range.worstBegan)} and ended at ${money(end.worst)}.`,
    `The best began in ${monthName(range.bestBegan)} and ended at ${money(end.best)}.`,
    `US market history: ${range.separate} separate ${stretchName(plan.months, true)} since ${since}.`,
    'This is what happened before, not a forecast.',
  );
  const about = [
    `The range uses every ${stretchName(plan.months, false)} from ${monthName(range.firstMonth)} to ${monthName(range.lastMonth)}.`,
    'Most of them share months with each other, so they are not separate tries.',
    'Returns are for the whole US share market, in US dollars, with dividends put back in.',
    'They are before costs and tax, and are not adjusted for inflation.',
  ];
  if (planCurrency !== 'USD') about.push('Your goal is not in US dollars, so the exchange rate would add a swing this does not show.');
  return { lead, about };
}
