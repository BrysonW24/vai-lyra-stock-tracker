import { daysBetween, monthsBetween } from '@/lib/goal';
import { cents, drawnFrom, isMoney, LEAST_SEPARATE, levelsFor, LONGEST_RANGE_YEARS, middleOf, MONTH, shareOf, SHORTEST_RANGE_YEARS, type Drawn, type MarketHistory, type PriceHistory, type SpreadPoint } from '@/lib/goal-range';

/**
 * A goal played through many made-up markets: how wide they spread, and how many ended at the goal or above.
 * Pure: no reads and no clock, and the same goal always gives the same answer.
 *
 * goal-range.ts replays the past in the order it happened. This one deals the past out in new orders, so a goal
 * is not held to the few long stretches there have been. It adds no new history: `separate` still says how little
 * there is. The count is of made-up markets. It is not a chance, and must never be worded as one.
 *
 * With `kind: 'history'` the months may not be passed on (see us-market-history.ts), so run it on the server and
 * send only the answer. With `kind: 'own'` there is nothing to protect and it can run on the phone.
 */

/** With this many, a count near half moves by about 1 in 100 if the markets are dealt again. */
export const MARKETS = 2000;
/** Months are dealt a year at a time, in the order they happened, so a fall that ran for months stays one fall. */
export const DEALT_TOGETHER = 12;
/** The most points a line is drawn with, as the road has. */
const MOST_POINTS = 60;
/** Any fixed number does. Changing it redraws every goal's picture. */
const SEED = 20261226;

export type MarketAssumption =
  /** Real months, and US prices when the answer should be in today's money. */
  | { kind: 'history'; history: MarketHistory; prices?: PriceHistory }
  /**
   * The reader's own figures, never ours: do not fill these in for them. The middle market grows by
   * `yearlyGrowthPct` a year. In about 2 years in 3 it lands between that growth times and divided by
   * 1 + `yearlySwingPct` / 100.
   */
  | { kind: 'own'; yearlyGrowthPct: number; yearlySwingPct: number };

export interface OutcomePlan {
  /** What the reader has today, in the plan's own currency. */
  amountNow: number;
  /** Added at the end of each month, after that month's move. It stays the same in plain dollars. */
  monthlyAmount: number;
  goalAmount: number;
  /** Both YYYY-MM-DD. */
  today: string;
  targetDate: string;
}

/** What the answer rests on, to be shown beside it. Show HISTORY_CREDIT with 'history', and PRICES_CREDIT when `pricesReadOn` is set. */
export type RestsOn =
  | ({ kind: 'history'; /** Whole years of real months. */ years: number; /** The day US prices were read. Null in plain dollars. */ pricesReadOn: string | null } & Drawn)
  | { kind: 'own'; yearlyGrowthPct: number; yearlySwingPct: number };

export type GoalOutcomes =
  | {
      status: 'ready';
      months: number;
      /** What 1 in 10 markets stood below, half stood below, and 1 in 10 stood above. */
      points: SpreadPoint[];
      markets: number;
      /** How many stood at the goal or above on the date. One that passed it and fell back is not counted. */
      reached: number;
      /** True when every amount is what it would buy at today's prices, and the goal was read that way too. */
      todaysMoney: boolean;
      restsOn: RestsOn;
    }
  /** The history cannot hold two separate stretches as long as the goal is away. */
  | ({ status: 'too_short' } & Drawn)
  | { status: 'date_passed' }
  /** Nearer than SHORTEST_RANGE_YEARS or further than LONGEST_RANGE_YEARS, as for the road. */
  | { status: 'outside_years' }
  | { status: 'unreadable' };

/** Mulberry32: evenly spread numbers from 0 up to 1. Whole-number sums only, so every phone deals the same markets. */
function dealer(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One month: what it multiplied money by, and what it multiplied prices by. */
interface Month {
  move: number;
  rise: number;
}

/** Gives a market's months one after another. Called with 0 when a new market starts. */
type Deal = (month: number) => Month;

/** Whole years of real months, each starting anywhere. The last month is followed by the first, so all are dealt alike. */
function fromHistory(months: Month[], next: () => number): Deal {
  let at = 0;
  return (month) => {
    at = month % DEALT_TOGETHER === 0 ? Math.floor(next() * months.length) : (at + 1) % months.length;
    return months[at]!;
  };
}

function fromOwn(yearlyGrowthPct: number, yearlySwingPct: number, next: () => number): Deal {
  const drift = Math.log(1 + yearlyGrowthPct / 100) / 12;
  const swing = Math.log(1 + yearlySwingPct / 100) / Math.sqrt(12);
  // Box-Muller: two even numbers make one from the bell curve. 1 - next() is never 0, so the log is always a number.
  return () => ({ move: Math.exp(drift + swing * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next())), rise: 1 });
}

/** The months to deal from, or why there are none. */
function readHistory({ history, prices }: Extract<MarketAssumption, { kind: 'history' }>, months: number): { months: Month[]; restsOn: RestsOn } | Extract<GoalOutcomes, { status: 'too_short' | 'unreadable' }> {
  const { firstMonth, moves } = history;
  if (!MONTH.test(firstMonth) || !moves.every((move) => Number.isFinite(move) && move > 0)) return { status: 'unreadable' };
  const levels = prices ? levelsFor(history, prices) : null;
  if (prices && !levels) return { status: 'unreadable' };
  // Prices can stop a month or two before the market does. Only months with both are dealt.
  const held = levels ? moves.slice(0, levels.length - 1) : moves;
  const drawn = drawnFrom(firstMonth, held.length, months);
  if (drawn.separate < LEAST_SEPARATE) return { status: 'too_short', ...drawn };
  return {
    months: held.map((move, i) => ({ move, rise: levels ? levels[i + 1]! / levels[i]! : 1 })),
    restsOn: { kind: 'history', years: Math.floor(held.length / 12), pricesReadOn: prices?.readOn ?? null, ...drawn },
  };
}

export function goalOutcomes(plan: OutcomePlan, assumption: MarketAssumption): GoalOutcomes {
  const { amountNow, monthlyAmount, goalAmount, today, targetDate } = plan;
  if (!isMoney(amountNow) || !isMoney(monthlyAmount) || amountNow + monthlyAmount === 0) return { status: 'unreadable' };
  if (!isMoney(goalAmount) || goalAmount === 0) return { status: 'unreadable' };
  if (daysBetween(today, targetDate) === null) return { status: 'unreadable' };
  const months = Math.round(monthsBetween(today, targetDate));
  if (months <= 0) return { status: 'date_passed' };
  if (months < SHORTEST_RANGE_YEARS * 12 || months > LONGEST_RANGE_YEARS * 12) return { status: 'outside_years' };

  const next = dealer(SEED);
  let deal: Deal;
  let restsOn: RestsOn;
  if (assumption.kind === 'history') {
    const read = readHistory(assumption, months);
    if ('status' in read) return read;
    deal = fromHistory(read.months, next);
    restsOn = read.restsOn;
  } else {
    const { yearlyGrowthPct, yearlySwingPct } = assumption;
    if (!Number.isFinite(yearlyGrowthPct) || yearlyGrowthPct <= -100 || !Number.isFinite(yearlySwingPct) || yearlySwingPct < 0) return { status: 'unreadable' };
    deal = fromOwn(yearlyGrowthPct, yearlySwingPct, next);
    restsOn = { kind: 'own', yearlyGrowthPct, yearlySwingPct };
  }

  // Only the months that are drawn are kept and sorted: that, not the dealing, is most of the work.
  const every = Math.ceil(months / MOST_POINTS);
  const drawnMonths = Array.from({ length: Math.ceil(months / every) }, (_, i) => i * every).concat(months);
  const stood = drawnMonths.map(() => new Float64Array(MARKETS));
  for (let market = 0; market < MARKETS; market += 1) {
    let worth = amountNow;
    let prices = 1;
    stood[0]![market] = worth;
    let point = 1;
    for (let month = 1; month <= months; month += 1) {
      const { move, rise } = deal(month - 1);
      worth = worth * move + monthlyAmount;
      prices *= rise;
      if (month === drawnMonths[point]) {
        stood[point]![market] = worth / prices;
        point += 1;
      }
    }
  }

  const ended = stood[stood.length - 1]!;
  if (!ended.every((amount) => Number.isFinite(amount))) return { status: 'unreadable' };
  const reached = ended.reduce((count, amount) => (cents(amount) >= cents(goalAmount) ? count + 1 : count), 0);
  const points = stood.map((amounts, i) => {
    const sorted = Array.from(amounts.sort());
    return { month: drawnMonths[i]!, low: cents(shareOf(sorted, 0.1)), middle: cents(middleOf(sorted)), high: cents(shareOf(sorted, 0.9)) };
  });
  return { status: 'ready', months, points, markets: MARKETS, reached, todaysMoney: assumption.kind === 'history' && Boolean(assumption.prices), restsOn };
}
