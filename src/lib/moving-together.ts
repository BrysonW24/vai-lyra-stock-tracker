/**
 * How your holdings have moved together: pair by pair, what they share, their worst days, and what past market falls
 * would have done to the shares held today. Every figure is of the past and says what it rests on. Nothing here is a forecast, a chance or
 * advice, and a screen must not word it as one.
 *
 * - BY WEEK, NOT BY DAY. The ASX shuts hours before New York opens, so the same date is not the same news. An ASX close
 *   is set beside the last US close before it, and moves are taken over five sessions, where the hours left matter little.
 * - EVERY STARTING DAY. Weeks counted from a Monday and from a Thursday give different answers, so the strength is the
 *   average of all five. How sure it is rests on the separate weeks only, never on the overlapping ones.
 * - TOO LITTLE IS SAID AS THAT. Under LEAST_WEEKS separate weeks a pair has no link, under LEAST_DAYS days there are no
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
/** From here two shares moved closely together. */
export const CLOSE_LINK = 0.7;
/** Under this there is no clear link. Over it there is one only when its margin also stays clear of zero. */
export const CLEAR_LINK = 0.3;
/** A fall in an index counts from here, in percent below its high. */
export const LEAST_FALL_PCT = 10;
/** Past prices must cover this much of today's money before the worst days or a fall are given a figure. A choice, not a measured limit: show the share covered beside the figure. */
export const LEAST_COVERED_PCT = 50;
/** Days that count needed before any are called the worst, or a typical day is given. */
export const LEAST_DAYS = 60;
export const WORST_DAYS = 10;

const WEEK = 5;
/** A close further than this from the day asked for is a share that was not trading, not a long weekend. */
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
  link: 'close' | 'partly' | 'none' | 'opposite';
  /** From -1, always opposite, to 1, always together. */
  strength: number;
  /** The strength could be anywhere between these: a 95% margin. */
  low: number;
  high: number;
  /** Of `weeks`, how many both rose or both fell. */
  sameWay: number;
}

export interface Together {
  span: TogetherSpan;
  /** The closest pair first. */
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
function readCloses(closes: ClosesBySymbol, symbol: string): IndexSeries | null {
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

function pairOf(symbols: [string, string], one: Side, two: Side, start: string): PairLink | (RestsOn & { symbols: [string, string]; link: null }) {
  const rows = linedUp(one, two, start);
  const weeks = Math.max(0, Math.floor((rows.length - 1) / WEEK));
  const rests: RestsOn = { days: rows.length, weeks, from: rows[0]?.day ?? null, to: rows[rows.length - 1]?.day ?? null };
  if (weeks < LEAST_WEEKS) return { symbols, link: null, ...rests };
  /** Separate weeks counted back from the last day, or from up to four sessions before it. */
  const weekly = (back: number): Array<[number, number]> => {
    const moves: Array<[number, number]> = [];
    for (let end = rows.length - 1 - back; end >= WEEK; end -= WEEK) {
      moves.push([Math.log(rows[end]!.one / rows[end - WEEK]!.one), Math.log(rows[end]!.two / rows[end - WEEK]!.two)]);
    }
    return moves;
  };
  const readings = [0, 1, 2, 3, 4].map((back) => strengthOf(weekly(back)));
  if (readings.some((reading) => reading === null)) return { symbols, link: null, ...rests };
  const strength = mean(readings as number[]);
  // Fisher's margin: even on this scale, where the strength itself is squeezed near its ends.
  const middle = Math.atanh(Math.max(-0.999999, Math.min(0.999999, strength)));
  const half = 1.96 / Math.sqrt(weeks - 3);
  const [low, high] = [Math.tanh(middle - half), Math.tanh(middle + half)];
  const clear = Math.abs(strength) >= CLEAR_LINK && (low > 0 || high < 0);
  const link = !clear ? 'none' : strength < 0 ? 'opposite' : strength >= CLOSE_LINK ? 'close' : 'partly';
  return { symbols, link, strength, low, high, sameWay: weekly(0).filter(([a, b]) => a * b > 0).length, ...rests };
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
      if (pair.link !== null) pairs.push(pair);
      else tooFew.push({ symbols: pair.symbols, days: pair.days, weeks: pair.weeks, from: pair.from, to: pair.to });
    }
  });
  pairs.sort((a, b) => b.strength - a.strength);
  return { span, pairs, tooFew, notRead: names.filter((name) => !sides.has(name)) };
}

/* ---- what they share ---- */

interface Worth {
  aud: number;
  currency: string;
}

/**
 * Why a holding is not in a figure. `read` is closes that could not be read now, which says nothing about the share.
 * `then` is closes that were read with no price on the days of that fall: not listed yet, or not trading.
 */
export type NotCounted = 'unclear' | 'price' | 'rate' | 'read' | 'then';
export interface NotInFigure {
  symbol: string;
  reason: NotCounted;
}

/** What each name is worth now in Australian dollars, its purchases added together. A name with any purchase that has no worth is left out whole. */
function worthOf(holdings: PortfolioHolding[], audPerUsd: number | null): { worth: Map<string, Worth>; leftOut: NotInFigure[] } {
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
  /** Days a holding had no price of its own to move from or to: not listed yet, or not trading. */
  price: number;
}

export type WorstDays = {
  /** How much of today's money every figure rests on, in percent. Holdings with no worth now are only in `leftOut`. */
  coveredPct: number;
  daysLeftOut: DaysLeftOut;
  leftOut: NotInFigure[];
} & (
  | {
      status: 'ready';
      /** Every day that counts, the oldest first. */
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
      /** Names with under LEAST_DAYS closes of their own in the year. One of these alone can leave too few days for all. */
      short: string[];
    }
);

/** The middle count, the lower of the two when the number of days is even. */
function middleFell(days: BookDay[]): number | null {
  const counts = days.map(({ fell }) => fell).sort((a, b) => a - b);
  return counts[Math.floor((counts.length - 1) / 2)] ?? null;
}

/**
 * Each day of the past year on the shares held today, and the worst of them. Every day starts from today's money, so a
 * share weighs the same in all of them: it is not what was held then.
 *
 * With an ASX share held, the days are the ASX's, and a US share is taken at the New York close of that morning. A day
 * counts only when every name has one move to set beside the others, so all days rest on the same money: Lyra-comms
 * ruled so on 26 December 2026. The others are counted in `daysLeftOut`, never filled in.
 * `traded` is the days each market was open, from the S&P 500 and the ASX 200. They tell a shut market from a share
 * that did not trade. Null when nothing held has a worth now.
 */
export function worstDays(holdings: PortfolioHolding[], closes: ClosesBySymbol, audPerUsd: number | null, traded: Record<Exchange, string[]>): WorstDays | null {
  const { worth, leftOut } = worthOf(holdings.filter((holding) => holding.quantity > 0), audPerUsd);
  const total = [...worth.values()].reduce((sum, { aud }) => sum + aud, 0);
  if (!(total > 0)) return null;
  const sides: Array<{ symbol: string; aud: number; market: Exchange; dates: string[]; priceOn: Map<string, number> }> = [];
  for (const [symbol, { aud }] of [...worth].sort(([a, x], [b, y]) => y.aud - x.aud || a.localeCompare(b))) {
    const series = readCloses(closes, symbol);
    if (series) sides.push({ symbol, aud, market: exchangeOf(symbol), dates: series.dates, priceOn: new Map(series.dates.map((day, at) => [day, series.closes[at]!])) });
    else leftOut.push({ symbol, reason: 'read' });
  }
  const counted = sides.reduce((sum, { aud }) => sum + aud, 0);
  const lead: Exchange = sides.some(({ market }) => market === 'ASX') ? 'ASX' : 'US';
  const datesIn = (market: Exchange) => sides.filter((side) => side.market === market).flatMap(({ dates }) => dates).sort();
  const open = (market: Exchange) => [...new Set([...datesIn(market), ...traded[market]])].sort();
  const last = datesIn(lead).pop() ?? '';
  const start = last ? dayBefore(last, { months: 12 }) : '';
  // Nothing after the last finished close: the index may already have a day that is still trading.
  const calendar = open(lead).filter((day) => day >= start && day <= last);
  // For each ASX day, where the last New York day before it stands in New York's own list.
  const newYork = lead === 'ASX' && sides.some(({ market }) => market === 'US') ? open('US') : null;
  let next = 0;
  const morning = calendar.map((day) => {
    while (newYork && next < newYork.length && newYork[next]! < day) next++;
    return next - 1;
  });

  const days: BookDay[] = [];
  const daysLeftOut: DaysLeftOut = { shut: 0, two: 0, price: 0 };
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
    const moves = sides.flatMap(({ symbol, market, priceOn }) => {
      const [from, to] = market === lead ? [calendar[at - 1], day] : [newYork?.[before], newYork?.[now]];
      const [was, is] = [priceOn.get(from ?? ''), priceOn.get(to ?? '')];
      return was && is ? [{ symbol, pct: (is / was - 1) * 100 }] : [];
    });
    if (moves.length < sides.length) {
      daysLeftOut.price += 1;
      return;
    }
    const pct = moves.reduce((sum, move, side) => sum + move.pct * sides[side]!.aud, 0) / counted;
    days.push({ day, pct, moves, fell: moves.filter((move) => move.pct < 0).length });
  });

  const rests = { coveredPct: (counted / total) * 100, daysLeftOut, leftOut };
  if (rests.coveredPct < LEAST_COVERED_PCT || days.length < LEAST_DAYS) {
    const short = sides.filter(({ dates }) => dates.filter((day) => day >= start).length < LEAST_DAYS).map(({ symbol }) => symbol);
    return { status: 'not_enough', count: days.length, short, ...rests };
  }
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
