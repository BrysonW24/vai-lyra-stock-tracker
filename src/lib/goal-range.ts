import { formatWholeCurrency } from '@/lib/format';

/**
 * How far the road to a goal has spread before: real past months of the US share market, replayed over a plan.
 * Pure: no reads, no clock. It says what happened, never what will happen, and never gives odds.
 *
 * A stretch is the plan's length in months. One starts in every month the history can hold a whole one, so none
 * is picked. Stretches overlap, so how many were replayed says little: only `separate`, the number that fit end
 * to end without sharing a month, is given out.
 *
 * Only the market's monthly moves are used, as percentages of the reader's own money. So every amount given back
 * is already in the plan's currency: never convert it again. Moves in the exchange rate are not in it.
 */

/** The shortest and longest plan this answers for. */
export const SHORTEST_RANGE_YEARS = 1;
export const LONGEST_RANGE_YEARS = 30;
/** From here on, rising prices change what the money buys enough to say so beside the range. */
export const INFLATION_BESIDE_YEARS = 10;
/** One try is not a range. */
export const LEAST_SEPARATE = 2;

/** Who made the history, shown wherever a range is. */
export const HISTORY_CREDIT = {
  name: "Kenneth R. French's data library",
  href: 'https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/data_library.html',
};

/** How many made-up markets goal-outcomes.ts deals. With this many, a count near half moves by about 1 in 100 if they are dealt again. */
export const MARKETS = 2000;

/** The US share market month by month, dividends included. Read on the server only: see us-market-history.ts. */
export interface MarketHistory {
  /** The month of the first move, as YYYY-MM. */
  firstMonth: string;
  /** What each month multiplied money by, oldest first: 1.02 is a rise of 2%. No month is missing. */
  moves: number[];
}

/** Who made the price index. The Bureau asks for `note` wherever its data service is used, with the day it was read. */
export const PRICES_CREDIT = {
  name: 'US Bureau of Labor Statistics',
  href: 'https://www.bls.gov/cpi/',
  note: 'BLS.gov cannot vouch for the data or analyses derived from these data after the data have been retrieved from BLS.gov.',
};

/** US consumer prices month by month. */
export interface PriceHistory {
  /** The month of the first level, as YYYY-MM. */
  firstMonth: string;
  /** The price level in each month, oldest first. No month is missing. */
  levels: number[];
  /** The day the newest of them was read, as YYYY-MM-DD. */
  readOn: string;
}

export interface RangePlan {
  /** What the reader has today, in the plan's own currency. */
  startAmount: number;
  /** Added at the end of each month, after that month's move. */
  monthlyAmount: number;
  /** From SHORTEST_RANGE_YEARS to LONGEST_RANGE_YEARS, once taken to the nearest month. */
  years: number;
}

/** The lowest and highest any stretch stood at after this many months, and the level half stood below. */
export interface RangePoint {
  month: number;
  worst: number;
  middle: number;
  best: number;
}

export interface Drawn {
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
    } & Drawn)
  | ({ status: 'only_one' } & Drawn)
  | ({ status: 'too_short' } & Drawn)
  /** The goal is nearer than SHORTEST_RANGE_YEARS or further than LONGEST_RANGE_YEARS. */
  | { status: 'outside_years' }
  | { status: 'unreadable' };

export const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

const monthNumber = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1;

/** The month `later` months on from one written YYYY-MM. */
function monthAfter(month: string, later: number): string {
  const number = monthNumber(month) + later;
  return `${String(Math.floor(number / 12)).padStart(4, '0')}-${String((number % 12) + 1).padStart(2, '0')}`;
}

/** The middle of a sorted list: halfway between the two middle ones when there is an even number. */
export const middleOf = (sorted: number[]) => (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.ceil((sorted.length - 1) / 2)]!) / 2;
const monthsIn = (years: number) => Math.round(years * 12);
export const cents = (value: number) => Math.round(value * 100) / 100;
export const isMoney = (value: number) => Number.isFinite(value) && value >= 0;

/**
 * Price levels from the month before the first move, one for each move after it. They may stop before the moves
 * do, when a month's prices are not in yet. Null when they start too late, cover no move, or hold a broken level.
 */
export function levelsFor(history: MarketHistory, prices: PriceHistory): number[] | null {
  if (!MONTH.test(prices.firstMonth)) return null;
  const from = monthNumber(history.firstMonth) - 1 - monthNumber(prices.firstMonth);
  if (from < 0) return null;
  const levels = prices.levels.slice(from, from + history.moves.length + 1);
  return levels.length > 1 && levels.every((level) => Number.isFinite(level) && level > 0) ? levels : null;
}

type Replay = { ok: false; range: Exclude<GoalRange, { status: 'ready' }> } | { ok: true; drawn: Drawn; months: number; worth: number[] };

/**
 * Replays every past stretch of the plan's length over the plan, each month in the order it happened, and hands
 * `see` what they stood at after each month, by the month each began. `worth` is where each ended.
 *
 * With `prices`, every amount is what it would buy at the prices of the month before its stretch began, which is
 * today's money for a plan that starts today. The monthly amount stays the same in plain dollars, as a reader's
 * would, so later ones buy less. The replay stops at the last month both histories hold, and `lastMonth` says so.
 */
function replay(history: MarketHistory, plan: RangePlan, prices: PriceHistory | undefined, see?: (month: number, worth: number[]) => void): Replay {
  const { startAmount, monthlyAmount, years } = plan;
  const months = monthsIn(years);
  const { firstMonth } = history;
  let { moves } = history;
  const no = (range: Exclude<GoalRange, { status: 'ready' }>): Replay => ({ ok: false, range });
  if (!isMoney(startAmount) || !isMoney(monthlyAmount) || startAmount + monthlyAmount === 0) return no({ status: 'unreadable' });
  if (!(months > 0)) return no({ status: 'unreadable' });
  if (!MONTH.test(firstMonth) || moves.length === 0 || !moves.every((move) => Number.isFinite(move) && move > 0)) return no({ status: 'unreadable' });

  if (months < SHORTEST_RANGE_YEARS * 12 || months > LONGEST_RANGE_YEARS * 12) return no({ status: 'outside_years' });
  const levels = prices ? levelsFor(history, prices) : null;
  if (prices && !levels) return no({ status: 'unreadable' });
  if (levels) moves = moves.slice(0, levels.length - 1);

  const drawn = drawnFrom(firstMonth, moves.length, months);
  if (drawn.separate === 0) return no({ status: 'too_short', ...drawn });
  if (drawn.separate < LEAST_SEPARATE) return no({ status: 'only_one', ...drawn });

  const standing = new Array<number>(stretchesIn(moves.length, months)).fill(startAmount);
  let worth = standing;
  see?.(0, worth);
  for (let month = 1; month <= months; month += 1) {
    for (let s = 0; s < standing.length; s += 1) standing[s] = standing[s]! * moves[s + month - 1]! + monthlyAmount;
    worth = levels ? standing.map((amount, s) => (amount * levels[s]!) / levels[s + month]!) : standing;
    see?.(month, worth);
  }
  return { ok: true, drawn, months, worth };
}

/** One stretch starts in every month the history can hold a whole one from. */
const stretchesIn = (held: number, months: number) => Math.max(0, held - months + 1);
export const drawnFrom = (firstMonth: string, held: number, months: number): Drawn => ({ separate: Math.floor(held / months), firstMonth, lastMonth: monthAfter(firstMonth, held - 1) });

const lowestFirst = (amounts: number[]) => [...amounts].sort((a, b) => a - b);

/** The lowest, the middle and the highest any stretch stood at, month by month. See `replay` for `prices`. */
export function replayPlan(history: MarketHistory, plan: RangePlan, prices?: PriceHistory): GoalRange {
  const points: RangePoint[] = [];
  const run = replay(history, plan, prices, (month, stood) => {
    const sorted = lowestFirst(stood);
    points.push({ month, worst: cents(sorted[0]!), middle: cents(middleOf(sorted)), best: cents(sorted[sorted.length - 1]!) });
  });
  if (!run.ok) return run.range;
  const { worth, drawn } = run;
  // To the cent, and the earliest when several tie, so a rounding crumb never picks the month.
  const began = (ended: number) => monthAfter(drawn.firstMonth, worth.findIndex((amount) => cents(amount) === cents(ended)));
  return {
    status: 'ready',
    points,
    worstBegan: began(worth.reduce((a, b) => Math.min(a, b))),
    bestBegan: began(worth.reduce((a, b) => Math.max(a, b))),
    ...drawn,
  };
}

/** What 1 in 10 stretches stood below, half stood below, and 1 in 10 stood above, after this many months. */
export interface SpreadPoint {
  month: number;
  low: number;
  middle: number;
  high: number;
}

export type GoalSpread =
  | ({
      status: 'ready';
      points: SpreadPoint[];
      /** How many stretches were replayed. They overlap, so this is never a number of separate tries. */
      stretches: number;
      /** How many of them ended at the goal or above. One that passed it and fell back is not counted. */
      reached: number;
    } & Drawn)
  | Exclude<GoalRange, { status: 'ready' }>;

/** Where a share of a sorted list falls, between the two nearest when it lands on neither. */
export function shareOf(sorted: number[], share: number): number {
  const at = (sorted.length - 1) * share;
  const below = sorted[Math.floor(at)]!;
  return below + (sorted[Math.ceil(at)]! - below) * (at - Math.floor(at));
}

/** The road as chart-goal-fan-v3.html draws it: the middle 8 in 10 of the stretches, and how many ended at `goal` or above. */
export function spreadPlan(history: MarketHistory, plan: RangePlan, goal: number, prices?: PriceHistory): GoalSpread {
  const points: SpreadPoint[] = [];
  const run = replay(history, plan, prices, (month, stood) => {
    const sorted = lowestFirst(stood);
    points.push({ month, low: cents(shareOf(sorted, 0.1)), middle: cents(middleOf(sorted)), high: cents(shareOf(sorted, 0.9)) });
  });
  if (!run.ok) return run.range;
  return { status: 'ready', points, ...reachedOf(run.worth, goal), ...run.drawn };
}

const reachedOf = (worth: number[], goal: number) => ({ stretches: worth.length, reached: worth.filter((amount) => cents(amount) >= cents(goal)).length });

/** Only the count, for the same goal with another amount added each month. Null when there is no range to count from. */
export function reachedWith(history: MarketHistory, plan: RangePlan, goal: number, prices?: PriceHistory): { stretches: number; reached: number } | null {
  const run = replay(history, plan, prices);
  return run.ok ? reachedOf(run.worth, goal) : null;
}

/** How many stretches of a length the history holds, for a length too long to draw. */
export function stretchCount(history: MarketHistory, years: number): { stretches: number } & Drawn {
  const months = Math.max(1, monthsIn(years));
  return { stretches: stretchesIn(history.moves.length, months), ...drawnFrom(history.firstMonth, history.moves.length, months) };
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

export interface RangeWords {
  /** Beside the range. */
  lead: string[];
  /** One tap down: what the range is drawn from and what it leaves out. */
  about: string[];
}

/**
 * The range in plain words, each line a whole sentence. Amounts are in the plan's own currency.
 *
 * `real` is the same plan replayed with prices. When it is there, a goal of INFLATION_BESIDE_YEARS or more leads
 * with today's money and keeps plain dollars one tap down, and a shorter one does the opposite.
 */
export function rangeWords(plan: RangePlan, planCurrency: string, range: GoalRange, real?: GoalRange): RangeWords {
  if (range.status === 'unreadable') return { lead: ['The past range could not be worked out.'], about: [] };
  if (range.status === 'outside_years') return { lead: [`This range is only worked out for goals ${SHORTEST_RANGE_YEARS} to ${LONGEST_RANGE_YEARS} years away.`], about: [] };
  const months = monthsIn(plan.years);
  const since = range.firstMonth.slice(0, 4);
  if (range.status === 'too_short') return { lead: [`US market history here starts in ${since}, so it holds no ${stretchName(months, false)}.`], about: [] };
  if (range.status === 'only_one') return { lead: [`Only one separate ${stretchName(months, false)} to go on, so there's no range to draw.`], about: [] };

  const money = (value: number) => formatWholeCurrency(value, planCurrency);
  const long = months >= INFLATION_BESIDE_YEARS * 12;
  const inReal = real?.status === 'ready' ? real : null;
  const main = long && inReal ? inReal : range;
  const other = !inReal ? null : long ? range : inReal;
  const end = main.points[main.points.length - 1]!;
  const inflation = 'These amounts are not adjusted for inflation.';

  const lead = [
    `The worst began in ${monthName(main.worstBegan)} and ended at ${money(end.worst)}.`,
    `The middle one ended at ${money(end.middle)}.`,
    `The best began in ${monthName(main.bestBegan)} and ended at ${money(end.best)}.`,
    `US market history: ${main.separate} separate ${stretchName(months, true)} since ${since}.`,
    ...(long ? [inReal ? "These amounts are in today's money: what they would buy at today's prices." : inflation] : []),
    'This is what happened before, not a forecast.',
  ];
  const about = [
    `The range uses every ${stretchName(months, false)} from ${monthName(main.firstMonth)} to ${monthName(main.lastMonth)}.`,
    'Most of them share months with each other, so they are not separate tries.',
    'Returns are for the whole US share market, in US dollars, with dividends put back in.',
    'They are before costs and tax.',
  ];
  if (other) {
    const last = other.points[other.points.length - 1]!;
    about.push(`${long ? 'Before taking out rising prices' : "In today's money"}, the worst ended at ${money(last.worst)}, the middle one at ${money(last.middle)} and the best at ${money(last.best)}.`);
    if (other.lastMonth !== main.lastMonth) about.push(`Those three use the months to ${monthName(other.lastMonth)}.`);
    if (plan.monthlyAmount > 0) about.push("The monthly amount stays the same, so in today's money the later ones are worth less.");
    about.push(`Rising prices are measured by US consumer prices${planCurrency === 'USD' ? '' : ', which can differ from prices where you live'}.`);
  } else if (!long) about.push(inflation);
  if (planCurrency !== 'USD') about.push('Your goal is not in US dollars, so the exchange rate would add a swing this does not show.');
  return { lead, about };
}
