/**
 * How far down from the top: the figures behind the drawdown chart. Depth is how far below the highest close so far,
 * so 0 is a new high and nothing is ever above it.
 *
 * - THE TOP DOES NOT FORGET. It is the highest close of everything read, up to five years, or for your holdings of the
 *   whole time you have held them. A shorter picture shows fewer days of the same line. Taking the top from the days
 *   shown would make "below its peak now" a different figure in each period.
 * - MONEY YOU ADD IS NEVER A GAIN OR A FALL. Your holdings are the one time-weighted line of `timeWeightedLine`. What
 *   that line leaves out is left out here: shares since sold, dividends and a currency's own move.
 * - CLOSES, NOT THE DAY'S HIGH OR LOW. Share splits are already taken out by the source. A dividend is not put back,
 *   so a share that pays a large one reads as a fall of that size.
 *
 * Figures only. The worst so far is not the worst there can be, and nothing here says what to do.
 */
import { addMonths } from '@/lib/goal';
import { rateInto, timeWeightedLine, type ClosesBySymbol, type TimeWeightedLine } from '@/lib/portfolio-lines';
import { currencyOf, isPriced } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

export interface Fall {
  /** YYYY-MM-DD, oldest first, from the first day with a figure. */
  days: string[];
  /** One a day: percent below the highest close so far. 0 on a new high, below 0 on every other day. */
  depths: number[];
  /** The last day's depth. */
  now: number;
  /** The day of the highest close. Its last day when it was reached more than once. */
  peakDay: string;
  /** The rise that would bring it back to that close, in percent. More than it fell, because it starts lower. */
  toGetBackPct: number;
}

export interface Deepest {
  pct: number;
  day: string;
  /** The day of the high it fell from. It can be before the days asked about. */
  peakDay: string;
}

/** Closes and levels carry rounding on the last digits, and a hair under the top is the top. */
const HAIR = 1e-9;

/** The falls along any line of prices or levels. Null with under two figures: one close has nothing to fall from. */
export function fallFrom(days: string[], levels: Array<number | null>): Fall | null {
  const kept = days.flatMap((day, at) => {
    const level = levels[at];
    return typeof level === 'number' && Number.isFinite(level) && level > 0 ? [{ day, level }] : [];
  });
  if (kept.length < 2) return null;
  let top = 0;
  let peakDay = '';
  const depths = kept.map(({ day, level }) => {
    if (level >= top * (1 - HAIR)) {
      top = Math.max(top, level);
      peakDay = day;
      return 0;
    }
    return (level / top - 1) * 100;
  });
  const now = depths[depths.length - 1]!;
  return { days: kept.map(({ day }) => day), depths, now, peakDay, toGetBackPct: now === 0 ? 0 : (100 / (100 + now) - 1) * 100 };
}

/** The deepest point on or after a day, the first of them when two are level. Null when it stood at its high throughout. */
export function deepestSince(fall: Fall, start: string): Deepest | null {
  let found: Deepest | null = null;
  let peakDay = fall.days[0]!;
  for (let place = 0; place < fall.days.length; place++) {
    const [day, pct] = [fall.days[place]!, fall.depths[place]!];
    if (pct === 0) peakDay = day;
    else if (day >= start && (!found || pct < found.pct)) found = { pct, day, peakDay };
  }
  return found;
}

export interface PastLimit {
  /** The first close past the limit. */
  from: string;
  /** The first close back inside it. Null while it is still past. */
  until: string | null;
}

/**
 * The latest time it closed further down than the reader said they would sit through. `limitPct` is 20 for a fall of
 * 20%. Exactly 20% down has reached the limit and is not past it. Null when it never was.
 */
export function pastLimit(fall: Fall, limitPct: number): PastLimit | null {
  let found: PastLimit | null = null;
  for (let place = 0; place < fall.days.length; place++) {
    const day = fall.days[place]!;
    const past = fall.depths[place]! < -limitPct - HAIR;
    if (past && (!found || found.until)) found = { from: day, until: null };
    else if (!past && found && !found.until) found = { from: found.from, until: day };
  }
  return found;
}

/** The periods the chart draws. Your holdings have 'Held' in place of five years. */
export const FALL_SPANS = ['6M', '1Y', '5Y', 'Held'] as const;
export type FallSpan = (typeof FALL_SPANS)[number];

/** The first day a period draws, counted back from the fall's own last day. */
export function spanStart(fall: Fall, span: FallSpan): string {
  const first = fall.days[0]!;
  if (span === 'Held') return first;
  const start = addMonths(fall.days[fall.days.length - 1]!, span === '6M' ? -6 : span === '1Y' ? -12 : -60)!;
  return start > first ? start : first;
}

/** One share below its own highest close. Ask for five years of closes. Null when they were not read. */
export function shareFall(closes: ClosesBySymbol[string]): (Fall & { lastDayOpen: boolean }) | null {
  const fall = closes ? fallFrom(closes.dates, closes.closes) : null;
  return fall && { ...fall, lastDayOpen: closes!.lastDayFinished === false };
}

export interface SincePeak {
  /**
   * What everything counted has gained or lost in money since the high, in the currency asked for. It can be above 0
   * below the high, when shares bought on the way down have risen since.
   */
  money: number;
  /**
   * One a name, the largest loss first. They add up to `money`, but the largest loss can be more than all of it when
   * another name rose. So a screen may say a name fell the most, and not that it did most of it.
   */
  names: Array<{ symbol: string; money: number }>;
}

export interface HoldingsFall {
  /** Null when nothing has been held across two closes: `leftOut` then says why. */
  fall: Fall | null;
  /** Null at the high itself, or when a currency has no rate into the one asked for: a part of the money is not the money. */
  sincePeak: SincePeak | null;
  /** A purchase was made well before the first close read, so this is the fall of what was read and not of the whole time held. */
  cutShort: boolean;
  /** Purchases not in the figure, each name once with why. */
  leftOut: TimeWeightedLine<'Held'>['leftOut'];
  /** The last figure is of a day still trading as it was read. */
  lastDayOpen: boolean;
}

interface Lot {
  symbol: string;
  since: string;
  shares: number;
  currency: string;
  series: NonNullable<ClosesBySymbol[string]>;
}

/**
 * Everything you hold as one line, below its highest close while you held it. Ask for five years of closes.
 * `currency` is the one the money is given in. Null when no prices were read.
 */
export function holdingsFall(holdings: PortfolioHolding[], closes: ClosesBySymbol, audPerUsd: number | null, currency: string): HoldingsFall | null {
  const line = timeWeightedLine(holdings, closes, null, audPerUsd, 'Held');
  if (!line) return null;
  const fall = line.changePct === null ? null : fallFrom(line.days, line.points.map((point) => (point === null ? null : 1 + point / 100)));
  const lots = fall ? countedLots(holdings, closes, line) : [];
  return {
    fall,
    sincePeak: fall && fall.now < 0 ? moneySince(lots, fall, currency, audPerUsd) : null,
    cutShort: lots.some(({ since, series }) => midnight(series.dates[0]!) - midnight(since) > NEAR_MS),
    leftOut: line.leftOut,
    lastDayOpen: line.lastDayOpen,
  };
}

/** A weekend, a holiday or a new listing's first days sit between a purchase and its first close. A longer gap is prices not read. */
const NEAR_MS = 31 * 86_400_000;
const midnight = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** The purchases in the line, by its own rules. A name it leaves out whole is out, and so is a purchase with no day or an unsure share count. */
function countedLots(holdings: PortfolioHolding[], closes: ClosesBySymbol, line: TimeWeightedLine<'Held'>): Lot[] {
  const out = new Set(line.leftOut.filter((row) => !row.partly).map((row) => row.symbol));
  return holdings.flatMap((holding) => {
    const series = closes[holding.symbol];
    if (!series || out.has(holding.symbol) || !isPriced(holding) || !(holding.quantity > 0) || !holding.purchaseDate || holding.splitCheck) return [];
    return [{ symbol: holding.symbol, since: holding.purchaseDate.slice(0, 10), shares: holding.quantity, currency: currencyOf(holding), series }];
  });
}

/** The money each name has made or lost since the high. One exchange rate, today's, is used at both ends. */
function moneySince(lots: Lot[], fall: Fall, currency: string, audPerUsd: number | null): SincePeak | null {
  const end = fall.days[fall.days.length - 1]!;
  const byName = new Map<string, number>();
  for (const { symbol, since, shares, currency: own, series } of lots) {
    const rate = rateInto(own, currency, audPerUsd);
    if (rate === null) return null;
    // Bought after the high, it counts from the close it joined the line at.
    const from = since <= fall.peakDay ? fall.peakDay : fall.days.find((day) => day >= since);
    // Listed after the high, it has no close on that day and joined at its first.
    const was = from ? (closeOn(series, from) ?? series.closes[0]!) : null;
    const now = closeOn(series, end);
    if (was !== null && now !== null) byName.set(symbol, (byName.get(symbol) ?? 0) + (now - was) * shares * rate);
  }
  const names = [...byName].map(([symbol, money]) => ({ symbol, money })).sort((a, b) => a.money - b.money || a.symbol.localeCompare(b.symbol));
  return { money: names.reduce((sum, name) => sum + name.money, 0), names };
}

/** The close on a day, or the last one before it. Null when there is none. */
function closeOn(series: Lot['series'], day: string): number | null {
  let found: number | null = null;
  for (let place = 0; place < series.dates.length && series.dates[place]! <= day; place++) found = series.closes[place]!;
  return found;
}
