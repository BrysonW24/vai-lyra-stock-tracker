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
/** How many markets are handed back as thin lines: the first ones dealt, so nobody picks them. */
export const THIN_LINES = 36;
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
  /** What a fund charges a year, in percent, taken out a little each month. The reader's own figure; left out, none is taken. */
  yearlyFeePct?: number;
  /** Both YYYY-MM-DD. */
  today: string;
  targetDate: string;
}

/** What the answer rests on, to be shown beside it. Show HISTORY_CREDIT with 'history', and PRICES_CREDIT when `pricesReadOn` is set. */
export type RestsOn =
  | ({ kind: 'history'; /** Whole years of real months. */ years: number; /** The day US prices were read. Null in plain dollars. */ pricesReadOn: string | null } & Drawn)
  | { kind: 'own'; yearlyGrowthPct: number; yearlySwingPct: number };

/** What the real months averaged, before any fee, in plain dollars. Percent, to one decimal place. */
export interface PastAverages {
  yearlyGrowthPct: number;
  /** The same measure as the reader's own `yearlySwingPct`, over every 12 months in a row. */
  yearlySwingPct: number;
  /** Of every 100 stretches of 12 months, how many landed within that swing of the growth above. Say this figure, never a rule of thumb. */
  withinSwingPct: number;
  /** Null when no prices were given. */
  yearlyPriceRisePct: number | null;
}

/** One made-up market, in the same money as `points`. */
export interface MarketRun {
  /**
   * Never two points less than a year apart, and every `worth` after today to three figures. With the dealing changed for
   * each length, that makes it hard to work out a month from two answers side by side. The months may not be passed on.
   */
  points: Array<{ month: number; worth: number; putIn: number }>;
  /** The deepest drop from the highest point so far, month by month with the monthly amounts in. It can be deeper than the points show. */
  worstFallPct: number;
}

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
      /** Null with the reader's own figures. */
      past: PastAverages | null;
      yearlyFeePct: number;
      /** The markets that ended 1 in 10 from the bottom and 1 in 10 from the top. */
      badRun: MarketRun;
      goodRun: MarketRun;
      /** What THIN_LINES markets stood at, at the months in `badRun.points`. */
      thinLines: number[][];
    }
  /** The history cannot hold two separate stretches as long as the goal is away. */
  | ({ status: 'too_short' } & Drawn)
  | { status: 'date_passed' }
  /** Nearer than SHORTEST_RANGE_YEARS or further than LONGEST_RANGE_YEARS, as for the road. */
  | { status: 'outside_years' }
  | { status: 'unreadable' };

/** Where a dealer stands. */
type Place = [number, number, number, number];

/** cyrb128: four whole numbers from a text, all four changed by any letter of it. */
function placeFrom(text: string): Place {
  let [a, b, c, d]: Place = [1779033703, 3144134277, 1013904242, 2773480762];
  for (let i = 0; i < text.length; i += 1) {
    const letter = text.charCodeAt(i);
    a = b ^ Math.imul(a ^ letter, 597399067);
    b = c ^ Math.imul(b ^ letter, 2869860233);
    c = d ^ Math.imul(c ^ letter, 951274213);
    d = a ^ Math.imul(d ^ letter, 2716044179);
  }
  a = Math.imul(c ^ (a >>> 18), 597399067);
  b = Math.imul(d ^ (b >>> 22), 2869860233);
  c = Math.imul(a ^ (c >>> 17), 951274213);
  d = Math.imul(b ^ (d >>> 19), 2716044179);
  a ^= b ^ c ^ d;
  return [a, b ^ a, c ^ a, d ^ a];
}

/** sfc32: evenly spread numbers from 0 up to 1. Whole-number sums only, so every phone deals the same markets. `mark` and `back` deal one again. */
function dealer(text: string): { next: () => number; mark: () => Place; back: (mark: Place) => void } {
  let [a, b, c, d] = placeFrom(text);
  const next = () => {
    const sum = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (((c << 21) | (c >>> 11)) + sum) | 0;
    return (sum >>> 0) / 4294967296;
  };
  // The first few still show the text they came from.
  for (let i = 0; i < 15; i += 1) next();
  return { next, mark: () => [a, b, c, d], back: (mark) => { [a, b, c, d] = mark; } };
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

/** 77,431.2 is 77,400. */
const threeFigures = (value: number) => Number(value.toPrecision(3));
const oneDecimal = (value: number) => Number(value.toFixed(1)) || 0;

function averagesOf(months: Month[], priced: boolean): PastAverages {
  const usual = (each: number[]) => (each.reduce((sum, by) => sum + Math.log(by), 0) * 12) / each.length;
  const yearly = (each: number[]) => oneDecimal((Math.exp(usual(each)) - 1) * 100);
  const moves = months.map(({ move }) => move);
  const years = moves.slice(0, 1 - 12).map((_, i) => moves.slice(i, i + 12).reduce((sum, move) => sum + Math.log(move), 0));
  const mean = years.reduce((sum, year) => sum + year, 0) / years.length;
  const swing = Math.sqrt(years.reduce((sum, year) => sum + (year - mean) ** 2, 0) / years.length);
  return {
    yearlyGrowthPct: yearly(moves),
    yearlySwingPct: oneDecimal((Math.exp(swing) - 1) * 100),
    withinSwingPct: Math.round((years.filter((year) => Math.abs(year - usual(moves)) <= swing).length * 100) / years.length),
    yearlyPriceRisePct: priced ? yearly(months.map(({ rise }) => rise)) : null,
  };
}

/** The months a single market is drawn at: each whole year, then the last month, which is a year or more after the one before. */
const yearsDrawn = (months: number) => Array.from({ length: Math.floor(months / 12) }, (_, i) => i * 12).concat(months);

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
  const { amountNow, monthlyAmount, goalAmount, yearlyFeePct = 0, today, targetDate } = plan;
  if (!isMoney(amountNow) || !isMoney(monthlyAmount) || amountNow + monthlyAmount === 0) return { status: 'unreadable' };
  if (!isMoney(goalAmount) || goalAmount === 0) return { status: 'unreadable' };
  if (!Number.isFinite(yearlyFeePct) || yearlyFeePct < 0 || yearlyFeePct >= 100) return { status: 'unreadable' };
  if (daysBetween(today, targetDate) === null) return { status: 'unreadable' };
  const months = Math.round(monthsBetween(today, targetDate));
  if (months <= 0) return { status: 'date_passed' };
  if (months < SHORTEST_RANGE_YEARS * 12 || months > LONGEST_RANGE_YEARS * 12) return { status: 'outside_years' };

  // Each length is dealt afresh: dealt alike, a goal of 14 months would be the one of 13 with a single real month added.
  // The order also comes from the months themselves, so this file alone does not say which months were dealt.
  const { next, mark, back } = dealer(`${months}:${assumption.kind === 'history' ? assumption.history.moves.join() : 'own'}`);
  let past: PastAverages | null = null;
  let deal: Deal;
  let restsOn: RestsOn;
  if (assumption.kind === 'history') {
    const read = readHistory(assumption, months);
    if ('status' in read) return read;
    deal = fromHistory(read.months, next);
    restsOn = read.restsOn;
    past = averagesOf(read.months, Boolean(assumption.prices));
  } else {
    const { yearlyGrowthPct, yearlySwingPct } = assumption;
    if (!Number.isFinite(yearlyGrowthPct) || yearlyGrowthPct <= -100 || !Number.isFinite(yearlySwingPct) || yearlySwingPct < 0) return { status: 'unreadable' };
    deal = fromOwn(yearlyGrowthPct, yearlySwingPct, next);
    restsOn = { kind: 'own', yearlyGrowthPct, yearlySwingPct };
  }

  const kept = (1 - yearlyFeePct / 100) ** (1 / 12);
  /** Plays the next market dealt, a month at a time. Month 0 is today. */
  const play = (see: (month: number, worth: number, prices: number) => void) => {
    let worth = amountNow;
    let prices = 1;
    see(0, worth, prices);
    for (let month = 1; month <= months; month += 1) {
      const { move, rise } = deal(month - 1);
      worth = worth * move * kept + monthlyAmount;
      prices *= rise;
      see(month, worth, prices);
    }
  };

  // Only the months that are drawn are kept and sorted: that, not the dealing, is most of the work.
  const every = Math.ceil(months / MOST_POINTS);
  const drawnMonths = Array.from({ length: Math.ceil(months / every) }, (_, i) => i * every).concat(months);
  const stood = drawnMonths.map(() => new Float64Array(MARKETS));
  const marks: Place[] = [];
  for (let market = 0; market < MARKETS; market += 1) {
    marks.push(mark());
    let point = 0;
    play((month, worth, prices) => {
      if (month !== drawnMonths[point]) return;
      stood[point]![market] = worth / prices;
      point += 1;
    });
  }

  const ended = stood[stood.length - 1]!;
  if (!ended.every((amount) => Number.isFinite(amount))) return { status: 'unreadable' };
  const reached = ended.reduce((count, amount) => (cents(amount) >= cents(goalAmount) ? count + 1 : count), 0);

  const runMonths = yearsDrawn(months);
  const runOf = (market: number): MarketRun => {
    const run: MarketRun = { points: [], worstFallPct: 0 };
    let highest = 0;
    let fall = 0;
    let putIn = 0;
    back(marks[market]!);
    play((month, worth, prices) => {
      const real = worth / prices;
      // Each amount counts at what it could buy on the day it went in.
      putIn += month === 0 ? amountNow : monthlyAmount / prices;
      highest = Math.max(highest, real);
      if (highest > 0) fall = Math.max(fall, 1 - real / highest);
      if (month === runMonths[run.points.length]) run.points.push({ month, worth: month === 0 ? cents(real) : threeFigures(real), putIn: cents(putIn) });
    });
    return { ...run, worstFallPct: oneDecimal(fall * 100) };
  };
  // Ranked before the amounts below are put in order, which loses which market is which.
  const ranked = Array.from(ended.keys()).sort((a, b) => ended[a]! - ended[b]!);
  const runAt = (share: number) => runOf(ranked[Math.round((MARKETS - 1) * share)]!);

  const points = stood.map((amounts, i) => {
    const sorted = Array.from(amounts.sort());
    return { month: drawnMonths[i]!, low: cents(shareOf(sorted, 0.1)), middle: cents(middleOf(sorted)), high: cents(shareOf(sorted, 0.9)) };
  });
  return {
    status: 'ready',
    months,
    points,
    markets: MARKETS,
    reached,
    todaysMoney: assumption.kind === 'history' && Boolean(assumption.prices),
    restsOn,
    past,
    yearlyFeePct,
    badRun: runAt(0.1),
    goodRun: runAt(0.9),
    thinLines: Array.from({ length: THIN_LINES }, (_, market) => runOf(market).points.map(({ worth }) => worth)),
  };
}
