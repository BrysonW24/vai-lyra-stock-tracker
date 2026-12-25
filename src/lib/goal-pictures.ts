import { valueAfter } from '@/lib/goal';
import type { MarketHistory } from '@/lib/goal-range';

/**
 * The figures behind "Your goal in six pictures" (goal-teach-b-v3.html): arithmetic on the reader's own goal for
 * cards 1 to 4, and the US market's calendar years for cards 5 and 6. Nothing here is a forecast, and nothing here
 * sets a threshold: the two limits it draws are the reader's own.
 *
 * Only what is worked out from the market history leaves this file, year by year. The months themselves may not be
 * passed on (see us-market-history.ts).
 */

/** What the pictures are drawn from: an amount now, an amount each month, a steady yearly rate and a count of years. */
export interface PicturePlan {
  startAmount: number;
  monthlyAmount: number;
  yearlyPct: number;
  years: number;
  currency: string;
  /** The reader has no goal with a rate and a date, so the cards run on an example and say so. */
  example: boolean;
  /** The goal runs longer than the cards draw, so they stop at MOST_YEARS and say so. */
  shortened: boolean;
}

/** The example the cards run on with no goal yet: 10,000 at 8% a year for 8 years, nothing added. */
export const EXAMPLE_PLAN = { startAmount: 10_000, monthlyAmount: 0, yearlyPct: 8, years: 8 } as const;
/** Most years a card draws. A longer goal is drawn to here and the card says so. */
export const MOST_YEARS = 30;

/**
 * The reader's own goal as a plan for the pictures, or the example. A goal with no rate to speak of (no date, a
 * date that has passed, a rate of nought or below, a rate out of range) has no growth to draw, so it is the example.
 */
export function picturePlan(goal: { startAmount: number; monthlyAmount: number; yearlyPct: number | null; months: number | null; currency: string } | null, exampleCurrency: string): PicturePlan {
  const whole = goal && goal.yearlyPct !== null && goal.months !== null ? Math.round(goal.months / 12) : 0;
  if (!goal || goal.yearlyPct === null || !(goal.yearlyPct > 0) || whole < 1 || !(goal.startAmount > 0 || goal.monthlyAmount > 0)) {
    return { ...EXAMPLE_PLAN, currency: exampleCurrency, example: true, shortened: false };
  }
  return { startAmount: Math.max(0, goal.startAmount), monthlyAmount: Math.max(0, goal.monthlyAmount), yearlyPct: goal.yearlyPct, years: Math.min(whole, MOST_YEARS), currency: goal.currency, example: false, shortened: whole > MOST_YEARS };
}

const at = (plan: PicturePlan, pct: number, months: number, startAmount = plan.startAmount, monthlyAmount = plan.monthlyAmount) => valueAfter(startAmount, monthlyAmount, pct, months);

/** Card 1, growth on growth: what growth alone adds in each year, the amounts put in left out. */
export function growthByYear(plan: PicturePlan): number[] {
  return Array.from({ length: plan.years }, (_, year) => at(plan, plan.yearlyPct, (year + 1) * 12) - at(plan, plan.yearlyPct, year * 12) - plan.monthlyAmount * 12);
}

/**
 * Card 2, each month or all at once: the same money put in on day one against month by month, at each year's end
 * from the start. Null when nothing is added each month, since the two are then the same line.
 */
export function allAtOnce(plan: PicturePlan): { added: number; monthly: number[]; atOnce: number[]; ahead: number } | null {
  if (!(plan.monthlyAmount > 0)) return null;
  const added = plan.monthlyAmount * plan.years * 12;
  const ends = Array.from({ length: plan.years + 1 }, (_, year) => year * 12);
  const monthly = ends.map((months) => at(plan, plan.yearlyPct, months));
  const atOnce = ends.map((months) => at(plan, plan.yearlyPct, months, plan.startAmount + added, 0));
  return { added, monthly, atOnce, ahead: atOnce[plan.years]! - monthly[plan.years]! };
}

/** The yearly fees card 3 shows: the one it draws, and the two it gives as figures. */
export const FEE_DRAWN_PCT = 1;
export const FEES_BESIDE_PCT = [0.5, 2] as const;

/** Card 3, what a yearly fee has taken by each year's end: the plan at its rate, less the plan at its rate less the fee. */
export function feeTaken(plan: PicturePlan, feePct: number): number[] {
  return Array.from({ length: plan.years }, (_, year) => at(plan, plan.yearlyPct, (year + 1) * 12) - at(plan, plan.yearlyPct - feePct, (year + 1) * 12));
}

/** The equal spreads card 4 draws beside the reader's own. */
export const SPREADS = [1, 10, 25] as const;

/**
 * Card 4, one bet or many: what the whole portfolio loses, in percent, when one share halves and the others do not
 * move. `sharePct` is that share's part of the whole.
 */
export const halvedLoss = (sharePct: number): number => sharePct / 2;
/** The same for one share of `count` held in equal amounts. */
export const equalSpreadLoss = (count: number): number => 100 / count / 2;

/** One calendar year of the market: what it returned, in percent. */
export interface MarketYear {
  year: number;
  pct: number;
}

/**
 * The market's whole calendar years, oldest first: each is its twelve months multiplied together. A first or last
 * year with months missing is left out, so the history that starts in July 1926 gives years from 1927.
 */
export function marketYears(history: MarketHistory): MarketYear[] {
  const firstYear = Number(history.firstMonth.slice(0, 4));
  const firstMonth = Number(history.firstMonth.slice(5, 7));
  if (!Number.isInteger(firstYear) || !(firstMonth >= 1 && firstMonth <= 12)) return [];
  const skip = firstMonth === 1 ? 0 : 13 - firstMonth;
  const years: MarketYear[] = [];
  for (let from = skip, year = firstYear + (skip ? 1 : 0); from + 12 <= history.moves.length; from += 12, year += 1) {
    const grew = history.moves.slice(from, from + 12).reduce((all, move) => all * move, 1);
    years.push({ year, pct: (grew - 1) * 100 });
  }
  return years;
}

/** How many of the latest years card 5 draws. */
export const FALL_YEARS_DRAWN = 20;
/** The width of one column of card 6, in points of yearly return. */
export const SPREAD_STEP = 10;
/** A year "landed near the average" within this many points of it, either side. */
export const NEAR_AVERAGE_POINTS = 2;

export interface MarketPictures {
  firstYear: number;
  lastYear: number;
  count: number;
  fell: number;
  rose: number;
  /** The steady yearly rate that gives the same end over all the years, in percent. */
  averagePct: number;
  /** How many years landed within NEAR_AVERAGE_POINTS of the average. */
  nearAverage: number;
  /** The latest years, oldest first, for card 5. */
  latest: MarketYear[];
  /** The deepest fall among `latest`, or null when none of them fell. */
  worstLatest: MarketYear | null;
  /** Card 6: how many years landed in each SPREAD_STEP of return, lowest first. `from` is the column's lower edge. */
  spread: { from: number; count: number }[];
}

/** What cards 5 and 6 say, or null with too few years to say anything. */
export function marketPictures(history: MarketHistory): MarketPictures | null {
  const years = marketYears(history);
  if (years.length < FALL_YEARS_DRAWN) return null;
  const fell = years.filter(({ pct }) => pct < 0).length;
  const grew = years.reduce((all, { pct }) => all * (1 + pct / 100), 1);
  const averagePct = (Math.pow(grew, 1 / years.length) - 1) * 100;
  const latest = years.slice(-FALL_YEARS_DRAWN);
  const worst = latest.reduce((low, year) => (year.pct < low.pct ? year : low));
  const edge = (pct: number) => Math.floor(pct / SPREAD_STEP) * SPREAD_STEP;
  const lowest = Math.min(...years.map(({ pct }) => edge(pct)));
  const highest = Math.max(...years.map(({ pct }) => edge(pct)));
  const spread = Array.from({ length: (highest - lowest) / SPREAD_STEP + 1 }, (_, column) => {
    const from = lowest + column * SPREAD_STEP;
    return { from, count: years.filter(({ pct }) => edge(pct) === from).length };
  });
  return {
    firstYear: years[0]!.year,
    lastYear: years.at(-1)!.year,
    count: years.length,
    fell,
    rose: years.length - fell,
    averagePct,
    nearAverage: years.filter(({ pct }) => Math.abs(pct - averagePct) <= NEAR_AVERAGE_POINTS).length,
    latest,
    worstLatest: worst.pct < 0 ? worst : null,
    spread,
  };
}

/** How the made-up year falls: each month's share of the way down to the limit. It dips, comes back to its peak, then goes down. */
const WAY_DOWN = [0, 0.1, 0.04, 0, 0.15, 0.3, 0.42, 0.6, 0.72, 0.88, 0.95, 1];

/**
 * The second limit's picture: a made-up year, month by month, as depths below the peak in percent (0 or below). It
 * ends exactly at the reader's limit, so the line shows where "stop and look" sits. The shape is the same for
 * everyone; only the depth is theirs.
 */
export function madeUpFall(limitPct: number): number[] {
  const limit = Math.min(Math.max(limitPct, 0), 100);
  // A limit of nought is a flat line of plain noughts: `-0 * part` is negative nought, which is not the same number.
  return WAY_DOWN.map((part) => (part === 0 || limit === 0 ? 0 : -limit * part));
}

/** One name's part of everything held, in percent. */
export interface NameShare {
  symbol: string;
  pct: number;
}

/**
 * Each name's part of the holdings that could be valued, largest first, lots of one name added together. Empty when
 * nothing is valued. Cash is not a share, so it is left out: these are parts of what is invested.
 */
export function nameShares(valued: ReadonlyArray<{ holding: { symbol: string }; value: number }>): NameShare[] {
  const bySymbol = new Map<string, number>();
  for (const { holding, value } of valued) if (Number.isFinite(value) && value > 0) bySymbol.set(holding.symbol, (bySymbol.get(holding.symbol) ?? 0) + value);
  const total = [...bySymbol.values()].reduce((sum, value) => sum + value, 0);
  if (!(total > 0)) return [];
  return [...bySymbol].map(([symbol, value]) => ({ symbol, pct: (value / total) * 100 })).sort((a, b) => b.pct - a.pct || a.symbol.localeCompare(b.symbol));
}
