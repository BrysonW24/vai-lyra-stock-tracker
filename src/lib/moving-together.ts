/**
 * How your holdings have moved together: pair by pair, what they share, their worst days, and what past market falls
 * would have done to the shares held today. Every figure is of the past and says what it rests on. Nothing here is a forecast, a chance or
 * advice, and a screen must not word it as one.
 *
 * - BY WEEK, NOT BY DAY. The ASX shuts hours before New York opens, so the same date is not the same news. An ASX close
 *   is set beside the last US close before it, and moves are taken over five sessions, where the hours left matter little.
 * - EVERY STARTING DAY. Weeks counted from a Monday and from a Thursday give different answers, so the strength is the
 *   average of all five. How sure it is rests on the separate weeks only, never on the overlapping ones.
 * - TOO LITTLE IS SAID AS THAT. Under LEAST_WEEKS separate weeks a pair has no figure, under LEAST_DAYS days there are no
 *   worst days, and neither they nor a fall have a figure when past prices cover less than half of today's money.
 * - SHARE PRICES ONLY. A past day or fall is the move in the share price, in the share's own currency. It leaves out
 *   what the exchange rate did, and a screen must say so. Today's rate is used once, to add US and Australian money up.
 *
 * Closes have share splits taken out and dividends not put back in.
 */
import { fallFrom } from '@/lib/below-peak';
import { sectorOf } from '@/lib/market/sectors';
import { exchangeOf, type Exchange } from '@/lib/market-calendar';
import { themesOf, type IndexSeries } from '@/lib/portfolio-frame';
import { dayBefore, rateInto, type ClosesBySymbol } from '@/lib/portfolio-lines';
import { currencyOf, isPriced, noWorth, uniqueNames } from '@/lib/portfolio-totals';
import { WORLD_THEMES } from '@/lib/world/instruments';
import type { PortfolioHolding } from '@/types/scanner';

/** Separate weeks a pair needs before anything is said about it. */
export const LEAST_WEEKS = 30;
/** A fall in an index counts from here, in percent below its high. */
export const LEAST_FALL_PCT = 10;
/** Past prices must cover this much of today's money before the worst days or a fall are given a figure. Lyra's own choice: "How it is counted" says so, with the reader's own share beside it. */
export const LEAST_COVERED_PCT = 50;
/** Days that count needed before any are called the worst, or a typical day is given. Lyra's own choice too, said the same way with the reader's own days. */
export const LEAST_DAYS = 60;
export const WORST_DAYS = 10;

const WEEK = 5;
/**
 * A close further than this from the day asked for is a share that was not trading, not a long weekend. Five, because
 * Easter and the Christmas closures come to exactly five on the ASX, and for a US share beside an ASX day.
 */
const NEAR_DAYS = 5;
const daysBetween = (from: string, to: string) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

/* ---- pair by pair ---- */

export const TOGETHER_SPANS = ['1Y', '5Y'] as const;
export type TogetherSpan = (typeof TOGETHER_SPANS)[number];

export interface RestsOn {
  /** Trading days both have a close for. */
  days: number;
  /** Separate weeks in them. */
  weeks: number;
  /** The first and last of those days. Null when there are none. */
  from: string | null;
  to: string | null;
}

export interface PairLink extends RestsOn {
  /** The larger holding first. */
  symbols: [string, string];
  /** 1 is always the same way, 0 is no link, -1 is always opposite ways. Shown as it is, with no word such as "closely": no line between them is measured. */
  strength: number;
  /** The strength could be anywhere between these: a 95% margin. */
  low: number;
  high: number;
  /** Of `weeks`, how many both rose or both fell. */
  sameWay: number;
}

export interface Together {
  span: TogetherSpan;
  /** The highest strength first. */
  pairs: PairLink[];
  /** Pairs with too few weeks to say anything, or a price that never moved in them. */
  tooFew: Array<RestsOn & { symbols: [string, string] }>;
  /** Holdings whose closes were not read. */
  notRead: string[];
}

/** Finished closes only: a day still trading has no close yet. */
function finished(series: NonNullable<ClosesBySymbol[string]>): IndexSeries {
  const end = series.lastDayFinished === false ? series.dates.length - 1 : series.dates.length;
  const kept = series.dates.slice(0, end).flatMap((day, at) => (series.closes[at]! > 0 ? [[day, series.closes[at]!] as const] : []));
  return { dates: kept.map(([day]) => day), closes: kept.map(([, close]) => close) };
}

/** A name's finished closes, or null when there are none to read. */
export function readCloses(closes: ClosesBySymbol, symbol: string): IndexSeries | null {
  const read = closes[symbol];
  const series = read ? finished(read) : null;
  return series && series.dates.length > 0 ? series : null;
}

type Side = IndexSeries & { market: Exchange };

/** Both shares on the days they share. Across two markets, an ASX close goes with the last US close before that day. */
function linedUp(one: Side, two: Side, start: string): Array<{ day: string; one: number; two: number }> {
  // The strength and the count read the same either way round, so the ASX share can always lead.
  const [lead, other] = one.market === 'US' && two.market === 'ASX' ? [two, one] : [one, two];
  const sameMarket = lead.market === other.market;
  const rows: Array<{ day: string; one: number; two: number }> = [];
  let next = 0;
  lead.dates.forEach((day, at) => {
    while (next < other.dates.length && (sameMarket ? other.dates[next]! <= day : other.dates[next]! < day)) next++;
    const beside = other.dates[next - 1];
    if (day < start || !beside || (sameMarket ? beside !== day : daysBetween(beside, day) > NEAR_DAYS)) return;
    rows.push({ day, one: lead.closes[at]!, two: other.closes[next - 1]! });
  });
  return rows;
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** How closely two lists of moves go together, -1 to 1. Null when either never moved. */
function strengthOf(moves: Array<[number, number]>): number | null {
  const [oneMean, twoMean] = [mean(moves.map(([one]) => one)), mean(moves.map(([, two]) => two))];
  let [both, ones, twos] = [0, 0, 0];
  for (const [one, two] of moves) {
    both += (one - oneMean) * (two - twoMean);
    ones += (one - oneMean) ** 2;
    twos += (two - twoMean) ** 2;
  }
  return ones > 1e-12 && twos > 1e-12 ? Math.max(-1, Math.min(1, both / Math.sqrt(ones * twos))) : null;
}

function pairOf(symbols: [string, string], one: Side, two: Side, start: string): PairLink | (RestsOn & { symbols: [string, string]; strength: null }) {
  const rows = linedUp(one, two, start);
  const weeks = Math.max(0, Math.floor((rows.length - 1) / WEEK));
  const rests: RestsOn = { days: rows.length, weeks, from: rows[0]?.day ?? null, to: rows[rows.length - 1]?.day ?? null };
  if (weeks < LEAST_WEEKS) return { symbols, strength: null, ...rests };
  /** Separate weeks counted back from the last day, or from up to four sessions before it. */
  const weekly = (back: number): Array<[number, number]> => {
    const moves: Array<[number, number]> = [];
    for (let end = rows.length - 1 - back; end >= WEEK; end -= WEEK) {
      moves.push([Math.log(rows[end]!.one / rows[end - WEEK]!.one), Math.log(rows[end]!.two / rows[end - WEEK]!.two)]);
    }
    return moves;
  };
  const readings = [0, 1, 2, 3, 4].map((back) => strengthOf(weekly(back)));
  if (readings.some((reading) => reading === null)) return { symbols, strength: null, ...rests };
  const strength = mean(readings as number[]);
  // Fisher's margin: even on this scale, where the strength itself is squeezed near its ends.
  const middle = Math.atanh(Math.max(-0.999999, Math.min(0.999999, strength)));
  const half = 1.96 / Math.sqrt(weeks - 3);
  const [low, high] = [Math.tanh(middle - half), Math.tanh(middle + half)];
  return { symbols, strength, low, high, sameWay: weekly(0).filter(([a, b]) => a * b > 0).length, ...rests };
}

/** Every pair of holdings over the last year or five. Ask for five years of closes. Null with under two names: there is no pair. */
export function movedTogether(holdings: PortfolioHolding[], closes: ClosesBySymbol, audPerUsd: number | null, span: TogetherSpan): Together | null {
  const held = holdings.filter((holding) => holding.quantity > 0);
  const { worth } = worthOf(held, audPerUsd);
  const names = uniqueNames(held).sort((a, b) => (worth.get(b)?.aud ?? 0) - (worth.get(a)?.aud ?? 0) || a.localeCompare(b));
  if (names.length < 2) return null;
  const sides = new Map<string, Side>();
  for (const name of names) {
    const series = closes[name];
    if (series && series.closes.length > 1) sides.set(name, { ...finished(series), market: exchangeOf(name) });
  }
  const last = [...sides.values()].map(({ dates }) => dates[dates.length - 1] ?? '').sort().pop() ?? '';
  const start = last ? dayBefore(last, { months: span === '1Y' ? 12 : 60 }) : '';
  const read = names.filter((name) => sides.has(name));
  const pairs: PairLink[] = [];
  const tooFew: Together['tooFew'] = [];
  read.forEach((one, at) => {
    for (const two of read.slice(at + 1)) {
      const pair = pairOf([one, two], sides.get(one)!, sides.get(two)!, start);
      if (pair.strength !== null) pairs.push(pair);
      else tooFew.push({ symbols: pair.symbols, days: pair.days, weeks: pair.weeks, from: pair.from, to: pair.to });
    }
  });
  pairs.sort((a, b) => b.strength - a.strength);
  return { span, pairs, tooFew, notRead: names.filter((name) => !sides.has(name)) };
}

/* ---- what they share ---- */

export interface Worth {
  aud: number;
  currency: string;
}

/**
 * Why a holding is not in a figure. `read` is closes that could not be read now, which says nothing about the share.
 * `then` is closes that were read with no price on the days asked for: not listed yet, or no longer trading.
 */
export type NotCounted = 'unclear' | 'price' | 'rate' | 'read' | 'then';
export interface NotInFigure {
  symbol: string;
  reason: NotCounted;
}

/** What each name is worth now in Australian dollars, its purchases added together. A name with any purchase that has no worth is left out whole. */
export function worthOf(holdings: PortfolioHolding[], audPerUsd: number | null): { worth: Map<string, Worth>; leftOut: NotInFigure[] } {
  const worth = new Map<string, Worth>();
  const why = new Map<string, NotCounted>();
  for (const holding of holdings) {
    const currency = currencyOf(holding);
    const rate = rateInto(currency, 'AUD', audPerUsd);
    if (!isPriced(holding)) why.set(holding.symbol, noWorth(holding));
    else if (rate === null) why.set(holding.symbol, 'rate');
    else worth.set(holding.symbol, { aud: (worth.get(holding.symbol)?.aud ?? 0) + holding.marketValue * rate, currency });
  }
  for (const symbol of why.keys()) worth.delete(symbol);
  return { worth, leftOut: [...why].map(([symbol, reason]) => ({ symbol, reason })) };
}

export interface SharedExposure {
  /** `listed` is the exchange a share trades on. Lyra does not store the country a company is based in. */
  kind: 'theme' | 'sector' | 'listed' | 'currency';
  /** "Chips", "Financials", "US" or "ASX", "USD" or "AUD". */
  name: string;
  /** Of everything with a worth, in Australian dollars. */
  percent: number;
  /** The names in it, the largest first. Always two or more. */
  symbols: string[];
}

export interface SharedExposures {
  /** The biggest one of each kind that two or more holdings share. A kind they share nothing in is not here. Show SECTOR_CREDIT beside a sector. */
  biggest: SharedExposure[];
  leftOut: NotInFigure[];
}

const sectorsOf = (symbol: string): string[] => {
  const sector = sectorOf(symbol);
  return sector ? [sector.name] : [];
};

/** What most of the money has in common. A company can be in more than one theme. */
export function sharedExposures(holdings: PortfolioHolding[], audPerUsd: number | null): SharedExposures {
  const { worth, leftOut } = worthOf(holdings.filter((holding) => holding.quantity > 0), audPerUsd);
  const total = [...worth.values()].reduce((sum, { aud }) => sum + aud, 0);
  const names = [...worth].sort(([a, x], [b, y]) => y.aud - x.aud || a.localeCompare(b));
  const kinds: Array<[SharedExposure['kind'], (name: { symbol: string; currency: string }) => string[]]> = [
    ['theme', ({ symbol }) => themesOf(symbol).map((id) => WORLD_THEMES[id]!)],
    ['sector', ({ symbol }) => sectorsOf(symbol)],
    // A code with any other ending, such as London's .L, is neither.
    ['listed', ({ symbol }) => (/\.(?!AX$)/i.test(symbol) ? [] : [exchangeOf(symbol)])],
    ['currency', ({ currency }) => [currency]],
  ];
  const biggest = kinds.flatMap(([kind, groupsOf]) => {
    const groups = new Map<string, { aud: number; symbols: string[] }>();
    for (const [symbol, { aud, currency }] of names) {
      for (const name of groupsOf({ symbol, currency })) {
        const group = groups.get(name) ?? { aud: 0, symbols: [] };
        groups.set(name, { aud: group.aud + aud, symbols: [...group.symbols, symbol] });
      }
    }
    const [top] = [...groups].filter(([, { symbols }]) => symbols.length > 1).sort(([a, x], [b, y]) => y.aud - x.aud || a.localeCompare(b));
    return top && total > 0 ? [{ kind, name: top[0], percent: (top[1].aud / total) * 100, symbols: top[1].symbols }] : [];
  });
  return { biggest, leftOut };
}

/* ---- the worst days ---- */

export interface BookDay {
  /** The ASX day, or the US day when nothing held is listed on the ASX. */
  day: string;
  /** The move of the money counted, in percent. */
  pct: number;
  /** Every name counted, the largest holding first. */
  moves: Array<{ symbol: string; pct: number }>;
  /** How many of them fell. */
  fell: number;
}

/** Days that do not count, by why. A screen says how many and why in one line. */
export interface DaysLeftOut {
  /** ASX days with no New York close since the ASX day before: New York was shut. */
  shut: number;
  /** ASX days with two or more, after an ASX holiday: one day's move beside two. */
  two: number;
  /** Days a holding counted here had no price of its own to move from or to: not listed yet, or not trading. */
  price: number;
}

export interface ShortHistory {
  symbol: string;
  /** Days it has of its own. */
  days: number;
  /** YYYY-MM-DD */
  from: string;
}

export type WorstDays = {
  /** How much of today's money every figure rests on, in percent. Holdings with no worth now are only in `leftOut`. */
  coveredPct: number;
  /**
   * Names with under LEAST_DAYS days of their own, left out so a new share does not hide the others (Lyra-comms's
   * ruling, 26 December 2026). `from` is the first day Lyra holds a price for, which is not always the day it was
   * listed: "prices held since", and "listed since" only from a read that knows the listing day.
   */
  short: ShortHistory[];
  daysLeftOut: DaysLeftOut;
  leftOut: NotInFigure[];
} & (
  | {
      status: 'ready';
      /** Every day that counts, the oldest first. With under two names in `moves` there is nothing to fall together. */
      days: BookDay[];
      /** Up to WORST_DAYS of them, the deepest fall first. A day that did not fall is never here. */
      worst: BookDay[];
      /** How many names fell on the middle one of `worst`, and of `days`. Show the number of days beside each. Null when no day fell. */
      typicalFell: { worst: number | null; every: number | null };
    }
  | {
      status: 'not_enough';
      /** Days that count. */
      count: number;
    }
);

/** The middle count, the lower of the two when the number of days is even. */
function middleFell(days: BookDay[]): number | null {
  const counts = days.map(({ fell }) => fell).sort((a, b) => a - b);
  return counts[Math.floor((counts.length - 1) / 2)] ?? null;
}

type Priced = { symbol: string; aud: number; market: Exchange; dates: string[]; priceOn: Map<string, number> };

/** The days a market was open, from its index and the shares held in it. */
const openDays = (sides: Priced[], traded: Record<Exchange, string[]>, market: Exchange) =>
  [...new Set([...sides.filter((side) => side.market === market).flatMap(({ dates }) => dates), ...traded[market]])].sort();

/**
 * The past year's days for these names. With an ASX share among them the days are the ASX's, and a US share is taken at
 * the New York close of that morning. A day counts only when every name has one move to set beside the others, so all
 * days rest on the same money (Lyra-comms's ruling, 26 December 2026). `own` is how many each name has by itself.
 */
function daysOf(sides: Priced[], traded: Record<Exchange, string[]>): { days: BookDay[]; daysLeftOut: DaysLeftOut; own: number[] } {
  const daysLeftOut: DaysLeftOut = { shut: 0, two: 0, price: 0 };
  // The index has days of its own, and with no name to count none of them is a day of this book.
  if (sides.length === 0) return { days: [], daysLeftOut, own: [] };
  const lead: Exchange = sides.some(({ market }) => market === 'ASX') ? 'ASX' : 'US';
  const open = openDays(sides, traded, lead);
  // The index may already have a day that is still trading. Its last day is used only when a share held has closed on it.
  const closed = sides.filter(({ market }) => market === lead).flatMap(({ dates }) => dates.slice(-1)).sort().pop() ?? '';
  const beforeLast = open[open.length - 2] ?? '';
  const last = closed > beforeLast ? closed : beforeLast;
  const start = last ? dayBefore(last, { months: 12 }) : '';
  const calendar = open.filter((day) => day >= start && day <= last);
  // For each ASX day, where the last New York day before it stands in New York's own list.
  const newYork = lead === 'ASX' && sides.some(({ market }) => market === 'US') ? openDays(sides, traded, 'US') : null;
  let next = 0;
  const morning = calendar.map((day) => {
    while (newYork && next < newYork.length && newYork[next]! < day) next++;
    return next - 1;
  });

  const counted = sides.reduce((sum, { aud }) => sum + aud, 0);
  const own = sides.map(() => 0);
  const days: BookDay[] = [];
  calendar.forEach((day, at) => {
    if (at === 0) return;
    const [before, now] = [morning[at - 1]!, morning[at]!];
    if (newYork && now === before) {
      daysLeftOut.shut += 1;
      return;
    }
    if (newYork && now - before > 1) {
      daysLeftOut.two += 1;
      return;
    }
    const moves = sides.flatMap(({ symbol, market, priceOn }, side) => {
      const [from, to] = market === lead ? [calendar[at - 1], day] : [newYork?.[before], newYork?.[now]];
      const [was, is] = [priceOn.get(from ?? ''), priceOn.get(to ?? '')];
      if (!was || !is) return [];
      own[side]! += 1;
      return [{ symbol, pct: (is / was - 1) * 100 }];
    });
    if (moves.length < sides.length) {
      daysLeftOut.price += 1;
      return;
    }
    const pct = moves.reduce((sum, move, side) => sum + move.pct * sides[side]!.aud, 0) / counted;
    days.push({ day, pct, moves, fell: moves.filter((move) => move.pct < 0).length });
  });
  return { days, daysLeftOut, own };
}

/**
 * Each day of the past year on the shares held today, and the worst of them. Every day starts from today's money, so a
 * share weighs the same in all of them: it is not what was held then.
 *
 * A share that no longer trades, or has under LEAST_DAYS days, is left out by name and the rest are counted: kept in,
 * it would take its missing days from every other share. Days that do not count are in `daysLeftOut`, never filled in.
 * `traded` is the days each market was open, from the S&P 500 and the ASX 200. They tell a shut market from a share
 * that did not trade. Null when nothing held has a worth now.
 */
export function worstDays(holdings: PortfolioHolding[], closes: ClosesBySymbol, audPerUsd: number | null, traded: Record<Exchange, string[]>): WorstDays | null {
  const { worth, leftOut } = worthOf(holdings.filter((holding) => holding.quantity > 0), audPerUsd);
  const total = [...worth.values()].reduce((sum, { aud }) => sum + aud, 0);
  if (!(total > 0)) return null;
  const read: Priced[] = [];
  for (const [symbol, { aud }] of [...worth].sort(([a, x], [b, y]) => y.aud - x.aud || a.localeCompare(b))) {
    const series = readCloses(closes, symbol);
    if (series) read.push({ symbol, aud, market: exchangeOf(symbol), dates: series.dates, priceOn: new Map(series.dates.map((day, at) => [day, series.closes[at]!])) });
    else leftOut.push({ symbol, reason: 'read' });
  }
  let sides = read.filter(({ symbol, market, dates }) => {
    const trading = daysBetween(dates[dates.length - 1]!, openDays(read, traded, market).pop()!) <= NEAR_DAYS;
    if (!trading) leftOut.push({ symbol, reason: 'then' });
    return trading;
  });

  const short: ShortHistory[] = [];
  let found = daysOf(sides, traded);
  // Again without the short ones, as the others' days can change: with its only ASX share gone, a book is on US days.
  for (;;) {
    const { own } = found;
    const kept = sides.filter((_, side) => own[side]! >= LEAST_DAYS);
    if (kept.length === sides.length) break;
    short.push(...sides.flatMap(({ symbol, dates }, side) => (own[side]! < LEAST_DAYS ? [{ symbol, days: own[side]!, from: dates[0]! }] : [])));
    // Nothing left: the days they have stay, to say how far there is to go.
    if (kept.length === 0) break;
    sides = kept;
    found = daysOf(sides, traded);
  }

  const { days, daysLeftOut } = found;
  const rests = { coveredPct: (sides.reduce((sum, { aud }) => sum + aud, 0) / total) * 100, short, daysLeftOut, leftOut };
  if (rests.coveredPct < LEAST_COVERED_PCT || days.length < LEAST_DAYS) return { status: 'not_enough', count: days.length, ...rests };
  const worst = days.filter(({ pct }) => pct < 0).sort((a, b) => a.pct - b.pct || b.day.localeCompare(a.day)).slice(0, WORST_DAYS);
  return { status: 'ready', days, worst, typicalFell: { worst: middleFell(worst), every: middleFell(days) }, ...rests };
}

/* ---- past market falls ---- */

export interface MarketFall {
  /** The day of the index's high. */
  from: string;
  /** The day of its lowest close after it. */
  to: string;
  /** Below 0. */
  pct: number;
  /** Trading days from the high to the low. */
  days: number;
  /** The first close back at the high. Null while it is still below. */
  backOn: string | null;
  /** False when the high is the first close read, so the fall may have started earlier and been deeper. True says only that: never "this was the top". */
  highKnown: boolean;
}

/** Every fall of LEAST_FALL_PCT or more in an index's closes, the deepest first. Empty when there was none, null when there are too few closes. */
export function marketFalls(index: IndexSeries): MarketFall[] | null {
  const fall = fallFrom(index.dates, index.closes);
  if (!fall) return null;
  const falls: MarketFall[] = [];
  let high = 0;
  let low = 0;
  const close = (back: number | null) => {
    if (fall.depths[low]! <= -LEAST_FALL_PCT) {
      falls.push({ from: fall.days[high]!, to: fall.days[low]!, pct: fall.depths[low]!, days: low - high, backOn: back === null ? null : fall.days[back]!, highKnown: high > 0 });
    }
  };
  fall.depths.forEach((depth, at) => {
    if (depth === 0) {
      close(at);
      high = at;
      low = at;
    } else if (depth < fall.depths[low]!) low = at;
  });
  close(null);
  return falls.sort((a, b) => a.pct - b.pct);
}

export type FallOnHoldings = {
  /** How much of today's money had prices then, in percent. Holdings with no worth now are only in `leftOut`. */
  coveredPct: number;
  leftOut: NotInFigure[];
} & (
  | {
      status: 'ready';
      /** In Australian dollars: today's shares, moved as they moved from the index's high to its low. */
      money: number;
      /** The same, of the money counted. */
      pct: number;
      /** One a name, the largest loss first. They add up to `money`. */
      names: Array<{ symbol: string; money: number; pct: number }>;
    }
  | { status: 'not_enough' }
);

/**
 * The close that goes with a day on the index's own market. A day in New York ends after the ASX has shut, so it reaches
 * the next ASX close; a day in Sydney ends before New York opens, so it goes with the US close before. When the ASX has
 * not closed since a New York day, its last close is used, and that one is from before the news.
 */
function closeAt(series: IndexSeries, day: string, share: Exchange, index: Exchange): number | null {
  const after = series.dates.findIndex((date) => date > day);
  const onOrBefore = (after < 0 ? series.dates.length : after) - 1;
  const at =
    share === index ? onOrBefore
    : share === 'ASX' ? (after < 0 ? onOrBefore : after)
    : series.dates[onOrBefore] === day ? onOrBefore - 1
    : onOrBefore;
  const found = series.dates[at];
  return found && Math.abs(daysBetween(day, found)) <= NEAR_DAYS ? series.closes[at]! : null;
}

/**
 * What one past fall would have done to the shares held today, from the index's high to its low, on share prices alone:
 * what the exchange rate did between those days is not in it. It is not the worst these shares did: their own low can
 * fall on another day.
 * Null when nothing held has a worth now.
 */
export function fallOnHoldings(
  holdings: PortfolioHolding[],
  closes: ClosesBySymbol,
  audPerUsd: number | null,
  fall: Pick<MarketFall, 'from' | 'to'>,
  index: Exchange,
): FallOnHoldings | null {
  const { worth, leftOut } = worthOf(holdings.filter((holding) => holding.quantity > 0), audPerUsd);
  const total = [...worth.values()].reduce((sum, { aud }) => sum + aud, 0);
  if (!(total > 0)) return null;
  const names: Array<{ symbol: string; money: number; pct: number }> = [];
  let counted = 0;
  for (const [symbol, { aud }] of worth) {
    const series = readCloses(closes, symbol);
    const [was, then] = series ? [fall.from, fall.to].map((day) => closeAt(series, day, exchangeOf(symbol), index)) : [null, null];
    if (!was || !then) {
      leftOut.push({ symbol, reason: series ? 'then' : 'read' });
      continue;
    }
    const change = then / was - 1;
    names.push({ symbol, money: aud * change, pct: change * 100 });
    counted += aud;
  }
  const coveredPct = (counted / total) * 100;
  if (coveredPct < LEAST_COVERED_PCT) return { status: 'not_enough', coveredPct, leftOut };
  const money = names.reduce((sum, name) => sum + name.money, 0);
  return { status: 'ready', money, pct: (money / counted) * 100, names: names.sort((a, b) => a.money - b.money || a.symbol.localeCompare(b.symbol)), coveredPct, leftOut };
}
