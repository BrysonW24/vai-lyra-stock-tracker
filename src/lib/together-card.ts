/**
 * What the Portfolio page says about how the holdings move together: the words, the order and the scales of its three
 * cards and the sheets they open. The sums are `@/lib/moving-together`; portfolio-move-together-v3.html is the drawing.
 *
 * Everything is about the past. Nothing here says how strong a link is, what is likely, or what to buy or sell.
 */
import { fallScale } from '@/lib/fall-card';
import { formatNumber, formatSignedPercent, formatWholeCurrency, roundsToNothing } from '@/lib/format';
import { DEFAULT_DAY_ZONE, dayInWords, writtenDay } from '@/lib/local-day';
import { closeOn, exchangeOf, nyParts, US_MARKET_HALF_DAYS, type Exchange } from '@/lib/market-calendar';
import {
  fallOnHoldings, LEAST_COVERED_PCT, LEAST_DAYS, marketFalls, readCloses, sharedExposures, worstDays, worthOf,
  type BookDay, type FallOnHoldings, type MarketFall, type NotInFigure, type SharedExposure, type ShortHistory, type WorstDays,
} from '@/lib/moving-together';
import type { IndexSeries } from '@/lib/portfolio-frame';
import { nameList } from '@/lib/portfolio-first-card';
import type { ClosesBySymbol } from '@/lib/portfolio-lines';
import { SHARES_UNCLEAR, uniqueNames } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

/* ---- words ---- */

/** "-3.3%". A move too small for one place gets two, so a share that fell never reads as one that did not. */
export const moveWords = (pct: number): string => (pct === 0 ? '0.0%' : formatSignedPercent(pct, roundsToNothing(pct) ? 2 : 1));
/** The same with no sign, after "fell". */
export const sizeWords = (pct: number): string => moveWords(pct).replace(/^[+-]/, '');
/** "-A$18,309", or "+A$410" for the rare fall in which what is held rose. */
export const changeWords = (aud: number): string => `${Math.round(aud) > 0 ? '+' : ''}${formatWholeCurrency(aud, 'AUD')}`;
const money = (aud: number) => formatWholeCurrency(aud, 'AUD');
const daysWords = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;
/** "14 Jul": a day inside the past year, or beside its own year. */
export const shortDay = (day: string) => writtenDay(day).replace(/ \d{4}$/, '');
/** "3 Nov", with its year when that is not the last day's own. */
const dayBeside = (day: string, last: string) => (day.slice(0, 4) === last.slice(0, 4) ? shortDay(day) : writtenDay(day));

/** The share of today's money counted. Never "100%" when some is not, and never rounded up to the half it needs. */
export function coverWords(pct: number): string {
  if (pct < LEAST_COVERED_PCT) return `${Math.floor(pct)}%`;
  return pct < 100 - 1e-6 && Math.round(pct) >= 100 ? 'over 99%' : `${Math.round(pct)}%`;
}

/** From three up: one and two have words of their own. */
const COUNTS: Array<string | undefined> = [undefined, undefined, undefined, 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
/** "All four fell", "Both fell", "3 of 4 fell". */
export const fellWords = (fell: number, of: number): string =>
  fell !== of ? `${fell} of ${of} fell` : of === 2 ? 'Both fell' : `All ${COUNTS[of] ?? of} fell`;

const PLACES = ['The', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];

const WHY_NOT: Record<Exclude<NotInFigure['reason'], 'then'>, string> = {
  unclear: SHARES_UNCLEAR,
  price: 'no price today',
  // The rate missing can be a third currency's: Lyra holds only the US dollar's.
  rate: 'no rate for its currency today',
  read: 'prices could not be read just now',
};

/** Rows with one key, together, in the order the keys are first met. */
function together<Row>(rows: Row[], keyOf: (row: Row) => string): Row[][] {
  const groups = new Map<string, Row[]>();
  for (const row of rows) groups.set(keyOf(row), [...(groups.get(keyOf(row)) ?? []), row]);
  return [...groups.values()];
}

export interface OutLine {
  symbols: string[];
  why: string;
}

/**
 * Every name left out and why, a line each. A share with no recent price is never said to have stopped trading: Lyra
 * cannot tell that from a read that failed. Two or more quiet since the same day are most likely the read, so their
 * prices are said to be late (Lyra-comms's ruling, 26 December 2026).
 */
export function outLines(short: ShortHistory[], leftOut: NotInFigure[], closes: ClosesBySymbol, last: string): OutLine[] {
  const lastClose = (symbol: string) => readCloses(closes, symbol)?.dates.at(-1) ?? '';
  return [
    ...short.map(({ symbol, from, days }) => ({ symbols: [symbol], why: `prices held since ${dayBeside(from, last)}, ${daysWords(days)}` })),
    ...together(leftOut.filter(({ reason }) => reason === 'then'), ({ symbol }) => lastClose(symbol)).map((rows) => {
      const day = dayBeside(lastClose(rows[0]!.symbol), last);
      return { symbols: rows.map(({ symbol }) => symbol), why: rows.length > 1 ? `prices are late, last one ${day}` : `no price since ${day}` };
    }),
    ...othersOut(leftOut),
  ];
}

const othersOut = (leftOut: NotInFigure[]): OutLine[] =>
  together(leftOut.filter(({ reason }) => reason !== 'then'), ({ reason }) => reason).map((rows) => ({
    symbols: rows.map(({ symbol }) => symbol),
    why: WHY_NOT[rows[0]!.reason as keyof typeof WHY_NOT],
  }));

/** The same for a past fall, where a share with no price was not listed yet, or not held by Lyra that far back. */
const outOfFall = (leftOut: NotInFigure[]): OutLine[] => {
  const then = leftOut.filter(({ reason }) => reason === 'then');
  return [...(then.length ? [{ symbols: then.map(({ symbol }) => symbol), why: 'no price then' }] : []), ...othersOut(leftOut)];
};

export interface Counts {
  /** "Counts 7 of your 9, 93% of today's money". */
  line: string;
  coveredPct: number;
  out: OutLine[];
}
/**
 * What every percent here is a share of. A holding with no price, no rate or an unclear share count has no known worth
 * and could be the biggest, so with one the rest is never called all of today's money.
 */
const moneyWords = (unvalued: NotInFigure[]) => (unvalued.length ? 'the money Lyra can value today' : "today's money");
const countsOf = (names: number, leftOut: number, coveredPct: number, out: OutLine[], ofWhat: string): Counts | null =>
  out.length === 0 ? null : { line: `Counts ${names - leftOut} of your ${names}, ${coverWords(coveredPct)} of ${ofWhat}`, coveredPct, out };

/* ---- how they fell together ---- */

export interface WorstDay extends BookDay {
  /** "The worst of 243 days", "Third worst of 243 days". */
  place: string;
}

export type FirstCard =
  | {
      kind: 'ready';
      of: number;
      typical: { worst: number; every: number } | null;
      /** All the days counted. */
      days: number;
      /** In date order, as they are drawn. The deepest is `deepest`. */
      worst: WorstDay[];
      deepest: number;
      counts: Counts | null;
    }
  /** One holding, or one left to count. `held` says which. */
  | { kind: 'one'; held: 'one' | 'more'; counts: Counts | null }
  | { kind: 'days'; count: number; of: number; short: ShortHistory[]; since: string[]; counts: Counts | null }
  | { kind: 'money'; coveredPct: number; rows: Array<OutLine & { aud: number | null }> };

function firstCard(read: WorstDays, names: string[], worth: Map<string, { aud: number }>, closes: ClosesBySymbol, last: string, ofWhat: string): FirstCard {
  const out = outLines(read.short, read.leftOut, closes, last);
  const missing = read.short.length + read.leftOut.length;
  const counts = countsOf(names.length, missing, read.coveredPct, out, ofWhat);
  if (names.length === 1) return { kind: 'one', held: 'one', counts: null };
  if (read.status === 'not_enough') {
    if (read.coveredPct < LEAST_COVERED_PCT) {
      const rows = out.map((line) => {
        const each = line.symbols.map((symbol) => worth.get(symbol)?.aud ?? null);
        return { ...line, aud: each.some((aud) => aud === null) ? null : (each as number[]).reduce((sum, aud) => sum + aud, 0) };
      });
      return { kind: 'money', coveredPct: read.coveredPct, rows };
    }
    // The short ones are what the count is of here, so only the others are left out of it.
    const rest = outLines([], read.leftOut, closes, last);
    return {
      kind: 'days',
      count: read.count,
      of: names.length - read.leftOut.length,
      short: read.short,
      since: read.short.map(({ from }) => dayBeside(from, last)),
      counts: countsOf(names.length, read.leftOut.length, read.coveredPct, rest, ofWhat),
    };
  }
  const of = read.days[0]!.moves.length;
  if (of < 2) return { kind: 'one', held: 'more', counts };
  const { worst: typicalWorst, every } = read.typicalFell;
  const worst = read.worst
    .map((day, at): WorstDay => ({ ...day, place: `${at === 0 ? 'The worst' : `${PLACES[at] ?? `${at + 1}th`} worst`} of ${read.days.length} days` }))
    .sort((a, b) => a.day.localeCompare(b.day));
  return {
    kind: 'ready',
    of,
    typical: typicalWorst === null || every === null ? null : { worst: typicalWorst, every },
    days: read.days.length,
    worst,
    deepest: worst.findIndex(({ day }) => day === read.worst[0]?.day),
    counts,
  };
}

/* ---- the biggest thing they share ---- */

export interface SharedPart {
  /** Under the bar on a phone: "On the ASX". */
  name: string;
  /** Beside it on a laptop: "ASX". */
  short: string;
  names: Array<{ symbol: string; aud: number }>;
  aud: number;
}
export interface SharedCard {
  value: string;
  /** "Listed on the ASX". */
  what: string;
  note: string;
  parts: SharedPart[];
  /** "30% is in technology: NVDA and MSFT." */
  sector: string | null;
  /** A sector is named, so its source has to be. */
  credit: boolean;
}

const EXCHANGE: Record<Exchange, { listed: string; name: string; short: string }> = {
  ASX: { listed: 'Listed on the ASX', name: 'On the ASX', short: 'ASX' },
  US: { listed: 'Listed in the US', name: 'In the US', short: 'US' },
};
const DOLLARS: Record<string, string> = { AUD: 'Australian dollars', USD: 'US dollars' };

function sharedWords({ kind, name }: SharedExposure): { what: string; part: string; short: string } {
  if (kind === 'listed') return { what: EXCHANGE[name as Exchange].listed, part: EXCHANGE[name as Exchange].name, short: EXCHANGE[name as Exchange].short };
  if (kind === 'currency') return { what: `Priced in ${DOLLARS[name] ?? name}`, part: `In ${DOLLARS[name] ?? name}`, short: name };
  if (kind === 'theme') return { what: `In one theme: ${name}`, part: name, short: name };
  return { what: `In one sector: ${name}`, part: name, short: name };
}

export function sharedCard(holdings: PortfolioHolding[], audPerUsd: number | null): SharedCard | null {
  const { biggest } = sharedExposures(holdings, audPerUsd);
  // Where two are as big, the first: a theme says more than a sector, and either says more than an exchange.
  const top = biggest.reduce<SharedExposure | null>((best, next) => (!best || next.percent > best.percent + 1e-9 ? next : best), null);
  if (!top) return null;
  const { worth, leftOut } = worthOf(holdings.filter(({ quantity }) => quantity > 0), audPerUsd);
  const all = [...worth].map(([symbol, { aud }]) => ({ symbol, aud })).sort((a, b) => b.aud - a.aud || a.symbol.localeCompare(b.symbol));
  const words = sharedWords(top);
  const part = (names: SharedPart['names'], name: string, short: string): SharedPart => ({ name, short, names, aud: names.reduce((sum, { aud }) => sum + aud, 0) });
  const inside = part(all.filter(({ symbol }) => top.symbols.includes(symbol)), words.part, words.short);
  const outside = all.filter(({ symbol }) => !top.symbols.includes(symbol));
  const other = EXCHANGE[top.name === 'ASX' ? 'US' : 'ASX'];
  const oneExchange = top.kind === 'listed' && outside.every(({ symbol }) => !/\.(?!AX$)/i.test(symbol) && EXCHANGE[exchangeOf(symbol)] === other);
  const rest = part(outside, oneExchange ? other.name : 'Everything else', oneExchange ? other.short : 'The rest');
  const sector = top.kind === 'listed' || top.kind === 'currency' ? biggest.find(({ kind }) => kind === 'sector') : undefined;
  return {
    value: coverShare(top.percent),
    what: words.what,
    note: `${inside.names.length} of ${all.length + leftOut.length} holdings, ${money(inside.aud)}${leftOut.length ? `. Not counted: ${nameList(leftOut.map(({ symbol }) => symbol))}.` : ''}`,
    parts: outside.length ? [inside, rest] : [inside],
    sector: sector ? `${coverShare(sector.percent)} is in ${sector.name.toLowerCase()}: ${nameList(sector.symbols)}.` : null,
    credit: top.kind === 'sector' || Boolean(sector),
  };
}
const coverShare = (pct: number) => (pct < 1 ? 'Under 1%' : pct < 100 - 1e-6 && Math.round(pct) >= 100 ? 'Over 99%' : `${formatNumber(pct, 0)}%`);

/* ---- past falls of the S&P 500 ---- */

/** Falls drawn: two, the deepest first. */
const FALLS = 2;

export interface PastFall extends MarketFall {
  /** "2022", or "Feb 2025" when two of them began in one year. */
  name: string;
  on: FallOnHoldings;
  out: OutLine[];
}
export type ReadyFall = PastFall & { on: Extract<FallOnHoldings, { status: 'ready' }> };
export const isReady = (fall: PastFall): fall is ReadyFall => fall.on.status === 'ready';

export type FallsCard =
  | { kind: 'ready'; first: ReadyFall; falls: PastFall[]; what: string; counts: Counts | null }
  | { kind: 'none' }
  /** Falls there were, and too little of today's money had prices then. */
  | { kind: 'money'; says: string[] };

function fallsCard(holdings: PortfolioHolding[], names: string[], closes: ClosesBySymbol, audPerUsd: number | null, index: IndexSeries, ofWhat: string): FallsCard | null {
  // The index's last day may still be trading: a fall is over only when an earlier day closed back at the high.
  const falls = marketFalls({ dates: index.dates.slice(0, -1), closes: index.closes.slice(0, -1) });
  if (!falls) return null;
  const over = falls.filter(({ highKnown, backOn }) => highKnown && backOn !== null).slice(0, FALLS);
  if (over.length === 0) return { kind: 'none' };
  const years = over.map(({ from }) => from.slice(0, 4));
  const past = over.flatMap((fall, at): PastFall[] => {
    const on = fallOnHoldings(holdings, closes, audPerUsd, fall, 'US');
    const sameYear = years.some((year, other) => other !== at && year === years[at]);
    return on ? [{ ...fall, name: sameYear ? writtenDay(fall.from).replace(/^\d+ /, '') : years[at]!, on, out: outOfFall(on.leftOut) }] : [];
  });
  const first = past.find(isReady);
  if (!first) {
    const [worst] = past;
    if (!worst) return null;
    const share = Math.floor(worst.on.coveredPct);
    const then = worst.on.leftOut.filter(({ reason }) => reason === 'then').map(({ symbol }) => symbol);
    return {
      kind: 'money',
      says: [
        ...(then.length ? [`${nameList(then)} had no price then.`] : []),
        ...worst.out.filter(({ why }) => why !== 'no price then').map(({ symbols, why }) => `${nameList(symbols)}: ${why}.`),
        ...(share > 0 ? [`The rest is ${share}% of ${ofWhat}.`] : []),
      ],
    };
  }
  return {
    kind: 'ready',
    first,
    falls: past,
    what: `${names.length === 1 ? `Your ${names[0]}` : "Today's holdings"} in ${first.name}`,
    counts: names.length === 1 ? null : countsOf(names.length, first.on.leftOut.length, first.on.coveredPct, first.out, ofWhat),
  };
}

/** The scale of the picture: round lines under nought, none on its foot, where the years are. */
export function fallsScale(falls: PastFall[], limitPct: number | null): { marks: number[]; bottom: number } {
  const deepest = Math.min(...falls.flatMap((fall) => [fall.pct, isReady(fall) ? fall.on.pct : 0]));
  const { marks, bottom } = fallScale(deepest, limitPct, false);
  return { marks: marks.filter((mark) => mark < bottom), bottom };
}

/** "3 Jan to 12 Oct 2022", with both years when they differ. */
export const fallDates = ({ from, to }: MarketFall) => `${from.slice(0, 4) === to.slice(0, 4) ? shortDay(from) : writtenDay(from)} to ${writtenDay(to)}`;

/** "NVDA made 76% of the fall", said only when it is true: at least half of the money lost, and no more than all of it. */
export function mostOfFall({ on }: ReadyFall): string | null {
  const [top] = on.names;
  if (!top || on.names.length < 2 || !(on.money < 0) || top.money < on.money || top.money > on.money / 2) return null;
  return `${top.symbol} made ${coverShare((top.money / on.money) * 100).toLowerCase()} of the fall`;
}

/* ---- one day, in Sydney time ---- */

export interface DaySession {
  name: string;
  /** "closed 6am", with its day when that is not the ASX day: "closed Sat 6am". */
  closed: string;
  /** Percent of the line. */
  left: number;
  width: number;
}

const sydney = new Intl.DateTimeFormat('en-CA', { timeZone: DEFAULT_DAY_ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
/** Hours by Sydney's clock from the start of a day there. */
function sydneyHours(at: Date, day: string): { hours: number; date: string; hour: number } {
  const part = Object.fromEntries(sydney.formatToParts(at).map(({ type, value }) => [type, value]));
  const date = `${part.year}-${part.month}-${part.day}`;
  const hour = Number(part.hour) + Number(part.minute) / 60;
  return { hours: (Date.parse(date) - Date.parse(day)) / 3_600_000 + hour, date, hour };
}
const clock = (hour: number) => `${hour % 12 === 0 ? 12 : Math.floor(hour % 12)}${hour % 1 ? `:${String(Math.round((hour % 1) * 60)).padStart(2, '0')}` : ''}${hour < 12 ? 'am' : 'pm'}`;
const ASX_HOURS = [10, 16] as const;

/**
 * When each market's close in one day was, by Sydney's clock: New York shuts that morning, before the ASX opens. Null
 * when everything counted trades in one market, as there is then nothing to line up. `newYork` is the days it was open.
 */
export function daySessions(day: string, symbols: string[], newYork: string[]): DaySession[] | null {
  const us = symbols.filter((symbol) => exchangeOf(symbol) === 'US');
  const asx = symbols.filter((symbol) => exchangeOf(symbol) === 'ASX');
  const before = newYork.filter((open) => open < day).sort().pop();
  if (!us.length || !asx.length || !before) return null;
  const shut = closeOn(before);
  const long = US_MARKET_HALF_DAYS.has(before) ? 3.5 : 6.5;
  // New York's hours are read off its own clock, so the week when only one city has changed its clocks is right too.
  if (nyParts(shut).date !== before) return null;
  const close = sydneyHours(shut, day);
  const weekday = close.date === day ? '' : `${dayInWords(close.date).split(' ')[0]} `;
  const [start, end] = [(Date.parse(close.date) - Date.parse(day)) / 3_600_000 - 2, 18];
  const at = (hours: number) => ((hours - start) / (end - start)) * 100;
  const span = (from: number, to: number) => ({ left: at(from), width: at(to) - at(from) });
  const theOthers = `the other ${COUNTS[asx.length] ?? asx.length}`;
  return [
    { name: `New York: ${us.length > 2 ? `${us.length} shares` : nameList(us)}`, closed: `closed ${weekday}${clock(close.hour)}`, ...span(close.hours - long, close.hours) },
    { name: `ASX: ${asx.length > 2 ? theOthers : nameList(asx)}`, closed: `closed ${clock(ASX_HOURS[1])}`, ...span(...ASX_HOURS) },
  ];
}

/* ---- all of it ---- */

export interface TogetherCard {
  title: string;
  /** Every name with a worth, the largest first, then the rest: the order colours are given in. */
  names: string[];
  /** The last day counted, YYYY-MM-DD. */
  last: string;
  /** "Prices: Yahoo Finance, Wed 23 Dec close", or each day when they differ: on every screen with a figure, and on the sheets. */
  source: string;
  /** What every share of money here is of: "today's money", or "the money Lyra can value today" when a holding has no known worth. */
  ofWhat: string;
  /** False when a holding has no known worth. */
  allValued: boolean;
  first: FirstCard;
  shared: SharedCard | null;
  falls: FallsCard | null;
  counted: { days: number; coveredPct: number; left: WorstDays['daysLeftOut'] };
  /** What each name is worth, as a share of all of them. */
  shareOf: (symbol: string) => number | null;
  /** The days New York was open. */
  newYork: string[];
}

/** In the words of the card above it. A day counted here has always closed. */
const sourceWords = (day: string) => `Prices: Yahoo Finance, ${dayInWords(day)} close`;

export interface LastClose {
  symbol: string;
  market: Exchange;
  day: string;
}
/**
 * The day each share's own prices end on. One day for all only when it is one day for all: New York and the ASX often
 * end on different days, and a share can be halted ("last closes differ: ASX Thu 24 Dec, US Wed 23 Dec").
 */
export function lastCloses(ends: LastClose[]): string {
  const groups = together([...ends].sort((a, b) => b.day.localeCompare(a.day)), ({ day }) => day);
  const newest = groups[0]![0]!.day;
  if (groups.length === 1) return sourceWords(newest);
  const who = (rows: LastClose[]) => {
    const [{ market }] = rows as [LastClose];
    const oneMarket = rows.every((row) => row.market === market);
    if (oneMarket && rows.length === ends.filter((end) => end.market === market).length) return market;
    return rows.length > 2 ? `${rows.length} ${oneMarket ? `${market} ` : ''}shares` : nameList(rows.map(({ symbol }) => symbol));
  };
  const said = groups.map((rows) => `${who(rows)} ${rows[0]!.day.slice(0, 4) === newest.slice(0, 4) ? dayInWords(rows[0]!.day) : writtenDay(rows[0]!.day)}`);
  return `Prices: Yahoo Finance, last closes differ: ${said.join(', ')}`;
}

/** The same for one past day. Across two markets, New York's close in it is from the day before. */
export function daySource(day: string, symbols: string[], newYork: string[]): string {
  const before = newYork.filter((open) => open < day).sort().pop();
  const markets = new Set(symbols.map(exchangeOf));
  return markets.size > 1 && before ? `Prices: Yahoo Finance, ASX ${dayInWords(day)} close, US ${dayInWords(before)} close` : sourceWords(day);
}

/** Null when nothing held has a worth now, or no closes can be counted. */
export function togetherCard(holdings: PortfolioHolding[], closes: ClosesBySymbol, audPerUsd: number | null, indices: { USD: IndexSeries; AUD: IndexSeries | null }): TogetherCard | null {
  const held = holdings.filter(({ quantity }) => quantity > 0);
  const names = uniqueNames(held);
  const read = worstDays(held, closes, audPerUsd, { US: indices.USD.dates, ASX: indices.AUD?.dates ?? [] });
  if (!read) return null;
  // With too few days to count there is still a last close, on the ASX when a share held is listed there.
  const ends = names.flatMap((symbol) => {
    const day = readCloses(closes, symbol)?.dates.at(-1);
    return day ? [{ symbol, market: exchangeOf(symbol), day }] : [];
  });
  const lead = ends.some(({ market }) => market === 'ASX') ? 'ASX' : 'US';
  const last = (read.status === 'ready' ? read.days.at(-1)?.day : undefined) ?? ends.filter(({ market }) => market === lead).map(({ day }) => day).sort().pop();
  if (!last) return null;
  const { worth, leftOut: unvalued } = worthOf(held, audPerUsd);
  const ofWhat = moneyWords(unvalued);
  const total = [...worth.values()].reduce((sum, { aud }) => sum + aud, 0);
  const sized = [...names].sort((a, b) => (worth.get(b)?.aud ?? -1) - (worth.get(a)?.aud ?? -1) || a.localeCompare(b));
  return {
    title: names.length === 1 ? 'How your holding moves' : 'How your holdings move together',
    names: sized,
    last,
    source: lastCloses(ends),
    ofWhat,
    allValued: unvalued.length === 0,
    first: firstCard(read, names, worth, closes, last, ofWhat),
    shared: sharedCard(held, audPerUsd),
    falls: fallsCard(held, names, closes, audPerUsd, indices.USD, ofWhat),
    counted: { days: read.status === 'ready' ? read.days.length : read.count, coveredPct: read.coveredPct, left: read.daysLeftOut },
    shareOf: (symbol) => (worth.has(symbol) ? (worth.get(symbol)!.aud / total) * 100 : null),
    newYork: indices.USD.dates,
  };
}

export const FLOORS = { days: LEAST_DAYS, coveredPct: LEAST_COVERED_PCT } as const;
