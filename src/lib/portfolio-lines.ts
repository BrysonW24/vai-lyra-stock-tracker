/**
 * What Portfolio's pictures read: each holding's daily closes over the chosen period as a change from the
 * period's start, an index over the same days, and each holding's push on the day. Figures only: the screen
 * draws them, and nothing here says what to do. Every change is in the share's own currency, so no exchange
 * rate moves a line; a rate is used only to order holdings by size and to weigh them against each other.
 */
import type { IndexSeries } from '@/lib/portfolio-frame';
import { priceDayOf } from '@/lib/price-as-of';
import { costOf, currencyOf, hasCost, isPriced, noWorth } from '@/lib/portfolio-totals';
import type { ClosesRange } from '@/lib/market/daily-closes';
import type { PortfolioHolding } from '@/types/scanner';

/** Daily closes as /api/holdings/closes sends them. An index series carries no word on its last day. */
type Closes = IndexSeries & { lastDayFinished?: boolean };
export type ClosesBySymbol = Record<string, Closes | null | undefined>;

/** The one period switch (visual standard v3, 24 Dec 2026): a week, a month, a year, or since each share was bought. */
export const LINE_SPANS = ['1W', '1M', '1Y', 'Bought'] as const;
export type LineSpan = (typeof LINE_SPANS)[number];

/** The periods your one line can cover. Home draws 30 days; Portfolio's switch draws a week, a month and a year. */
export const PERIOD_SPANS = ['1W', '30D', '1M', '1Y'] as const;
export type PeriodSpan = (typeof PERIOD_SPANS)[number];
/** What the one line can be worked out over: a period, or the whole time you have held something. No switch offers the second. */
export type HeldSpan = PeriodSpan | 'Held';

/**
 * How far back the closes must reach for a period. The year asks for the long read: the source's own year starts
 * the day after the day a year is measured from (24 Dec 2025 for a year to 23 Dec 2026, seen on 24 Dec), so every
 * share would lose its first day and look newly listed.
 */
export const rangeFor = (span: LineSpan | PeriodSpan): ClosesRange => (span === 'Bought' || span === '1Y' ? '5y' : '1y');

export interface ChangeLine {
  /** One for each day asked for: the change from `base`, in percent. Null before the line starts. */
  points: Array<number | null>;
  /** The change on the last day. */
  changePct: number;
  /** The price 0% stands for: the close on the line's first day, or on "since bought" the average paid a share, buying fees included. */
  base: number;
  /** The day the line starts on: the first day asked for, or later for a share bought or first priced part way through. */
  from: string;
}

export interface HoldingLine extends ChangeLine {
  symbol: string;
  /**
   * True when the line's last point is a day still trading as it was read: the latest trade, not yet a close.
   * The price on the holding's row can be newer than it, so the screen says the line is of the day so far.
   */
  lastDayOpen: boolean;
  /** The day of the share's own last figure in the line: its last close, or on "since bought" the day of its row's price. Two markets can end a day apart, and a read is kept for hours. */
  to: string;
  /** Why the line starts after the period does: the share was bought inside it, or has no earlier price. Null when it does not. */
  late: 'bought' | 'listed' | null;
}

/**
 * Why a holding is not in a line. `new` is bought on or after the last day read, so there is no move to show yet.
 * `early` is bought well before the first daily price read. `checking` and `split` are a share count in doubt.
 */
export type NotInLine = 'unclear' | 'price' | 'rate' | 'closes' | 'date' | 'checking' | 'split' | 'cost' | 'early' | 'new';
export interface LeftOutOfLine {
  symbol: string;
  reason: NotInLine;
}

export interface HoldingLines {
  span: LineSpan;
  /** YYYY-MM-DD, oldest first: every day one of the holdings has a close on. */
  days: string[];
  /** One a holding, the largest first. Empty when none can be drawn, and `leftOut` then says why. */
  lines: HoldingLine[];
  /** Holdings with no line, each with why. */
  leftOut: LeftOutOfLine[];
}

/** The day that long before another. A day the earlier month does not have becomes that month's last day. */
export function dayBefore(end: string, back: { days: number } | { months: number }): string {
  const [year, month, date] = end.split('-').map(Number) as [number, number, number];
  if ('days' in back) return new Date(Date.UTC(year, month - 1, date - back.days)).toISOString().slice(0, 10);
  const day = new Date(Date.UTC(year, month - 1 - back.months, date));
  if (day.getUTCDate() !== date) day.setUTCDate(0);
  return day.toISOString().slice(0, 10);
}

const BACK: Record<PeriodSpan, Parameters<typeof dayBefore>[1]> = { '1W': { days: 7 }, '30D': { days: 30 }, '1M': { months: 1 }, '1Y': { months: 12 } };
const startOf = (span: PeriodSpan, end: string) => dayBefore(end, BACK[span]);

/**
 * The days a period draws. A period can start on a day nothing traded, a weekend or a holiday: it is then measured
 * from the last close on or before that day, so the first session after it is in the figure. (Starting on the
 * first close inside the period would drop that session's move.)
 */
function periodDays(every: IndexSeries[], start: string, end: string): string[] {
  const days = new Set<string>();
  let first: string | null = null;
  for (const { dates } of every) {
    for (const day of dates) {
      if (day > end) break;
      if (day > start) days.add(day);
      else if (first === null || day > first) first = day;
    }
  }
  if (first !== null) days.add(first);
  return [...days].sort();
}

/** An index this many days behind the shares was not read lately enough to be set beside them. A long weekend is shorter. */
const INDEX_BEHIND_DAYS = 5;

/** The last day read. Asked only of a series with closes. */
const lastDay = (series: IndexSeries): string => series.dates[series.dates.length - 1]!;

/** Whether a share traded inside the period. One that did not would draw as a flat line at its old price. */
const tradedIn = (series: IndexSeries, start: string, end: string) => series.dates.some((day) => day > start && day <= end);

/** A series read along the days: the close on each day, or the last one before it. Null until its first close. */
function along(series: IndexSeries, days: string[]): Array<number | null> {
  const out: Array<number | null> = [];
  let next = 0;
  let last: number | null = null;
  for (const day of days) {
    while (next < series.dates.length && series.dates[next]! <= day) last = series.closes[next++]!;
    out.push(last);
  }
  return out;
}

/** The values as changes from a base: their own first one unless a base is given. Null when there is nothing to measure. */
function changes(values: Array<number | null>, days: string[], given?: number): ChangeLine | null {
  const start = values.findIndex((value) => value !== null && value > 0);
  const base = given ?? values[start];
  if (start < 0 || typeof base !== 'number' || !(base > 0)) return null;
  const points = values.map((value) => (value === null ? null : (value / base - 1) * 100));
  const changePct = points[points.length - 1];
  return typeof changePct === 'number' ? { points, changePct, base, from: days[start]! } : null;
}

/** An index over the days a picture draws, as a change from the first of them. Null when it was not read. */
export function indexLine(series: IndexSeries | null | undefined, days: string[]): ChangeLine | null {
  return series && series.closes.length > 1 && days.length > 1 ? changes(along(series, days), days) : null;
}

interface Sized {
  symbol: string;
  /** Worth now in Australian dollars, for the order. */
  aud: number;
  shares: number;
  /** What was paid for all of it, buying fees included: the cost its row's gain is measured on. */
  paid: number;
  /** Worth now in its own currency, and the day of the price behind that. Null when no day is known for the price. */
  now: { worth: number; day: string; open: boolean } | null;
  /** The earliest purchase day. Null when a lot has none saved, so the first day it was held is not known. */
  since: string | null;
  /** What keeps "since bought" from being worked out: no purchase day, a share count in doubt, or no cost. */
  bar: 'date' | 'checking' | 'split' | 'cost' | null;
}

const rateOf = (currency: string, audPerUsd: number | null): number | null => (currency === 'AUD' ? 1 : currency === 'USD' ? audPerUsd : null);
/** What one unit of `from` is worth in `to`: 1 for the same currency, null with no rate for either. */
export function rateInto(from: string, to: string, audPerUsd: number | null): number | null {
  if (from === to) return 1;
  const [a, b] = [rateOf(from, audPerUsd), rateOf(to, audPerUsd)];
  return a !== null && b !== null && b > 0 ? a / b : null;
}

/** A holding's worth with the day of its price, on its exchange. Null when no day came with the price. */
function pricedNow(holding: PortfolioHolding): Sized['now'] {
  const day = priceDayOf({ symbol: holding.symbol, priceDay: holding.priceBarDay ?? holding.priceSessionDate, lastUpdated: holding.priceAsOf });
  return day ? { worth: holding.marketValue, day, open: holding.priceFinal === false } : null;
}

/**
 * The daily closes, ending on the price the holding's row shows and on that price's day. The gain since bought is then
 * one figure on the whole page: a price newer than the last close adds its day, and an older one ends the line on its own.
 */
function toRowPrice(series: Closes, { now, shares }: Sized): Closes {
  if (!now) return series;
  const before = series.dates.filter((day) => day < now.day);
  const open = now.open || (now.day === lastDay(series) && series.lastDayFinished === false);
  return { dates: [...before, now.day], closes: [...series.closes.slice(0, before.length), now.worth / shares], lastDayFinished: !open };
}

/**
 * One entry a name, lots added together. A lot with no price or no rate adds nothing; a name with none is left out.
 * The rate only puts two currencies on one scale for the order, so a book in one currency needs none: it is not
 * left without lines because the exchange rate could not be read.
 */
function sized(holdings: PortfolioHolding[], audPerUsd: number | null): { rows: Sized[]; leftOut: LeftOutOfLine[] } {
  const rows = new Map<string, Sized>();
  const why = new Map<string, NotInLine>();
  const oneCurrency = new Set(holdings.filter((holding) => isPriced(holding) && holding.quantity > 0).map(currencyOf)).size === 1;
  for (const holding of holdings) {
    const rate = oneCurrency ? 1 : rateOf(currencyOf(holding), audPerUsd);
    if (!isPriced(holding) || rate === null || !(holding.quantity > 0)) {
      if (!why.has(holding.symbol)) why.set(holding.symbol, isPriced(holding) && rate === null ? 'rate' : noWorth(holding));
      continue;
    }
    const day = holding.purchaseDate ? holding.purchaseDate.slice(0, 10) : null;
    const seen = rows.get(holding.symbol);
    const row: Sized = seen ?? { symbol: holding.symbol, aud: 0, shares: 0, paid: 0, now: pricedNow(holding), since: day, bar: null };
    row.aud += holding.marketValue * rate;
    row.shares += holding.quantity;
    row.paid += costOf(holding);
    if (seen && row.now) row.now.worth += holding.marketValue;
    // One lot with no day saved and the first day held is not known, whatever the others say.
    if (seen) row.since = day === null || row.since === null ? null : day < row.since ? day : row.since;
    row.bar ??= day === null ? 'date' : holding.splitCheck ? (holding.splitCheck === 'pending' ? 'checking' : 'split') : hasCost(holding) ? null : 'cost';
    rows.set(holding.symbol, row);
  }
  return {
    rows: [...rows.values()].sort((a, b) => b.aud - a.aud || a.symbol.localeCompare(b.symbol)),
    leftOut: [...why].filter(([symbol]) => !rows.has(symbol)).map(([symbol, reason]) => ({ symbol, reason })),
  };
}

/**
 * Every holding's name once, the largest first, then the names with no worth known. This is the order a page gives
 * colours in: build it once from every holding, so a picture that leaves a name out does not recolour the rest.
 */
export function namesBySize(holdings: PortfolioHolding[], audPerUsd: number | null): string[] {
  const { rows, leftOut } = sized(holdings, audPerUsd);
  return [...rows, ...leftOut].map((row) => row.symbol);
}

/**
 * How many days a purchase can sit outside the daily prices read and still belong to them. A weekend, a holiday or
 * the wait between an allotment and the first day of trading is shorter. Further before them, the purchase is too
 * early to draw; further after them, the prices had stopped, which is prices not read and not a recent purchase.
 */
const NEAR_DAYS = 31;
const daysApart = (from: string, to: string) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

/**
 * One line a holding for the chosen period, for its small chart and for "By holding".
 *
 * A week, a month and a year end on the latest close any holding has, and are measured from the last close on or
 * before the day that long before it. Each line is the share's own price in its own currency. A share bought
 * inside the period starts on the day it was bought, at that day's close, and one with no earlier price starts on
 * its first close: `from` and `late` say so, and the line is never stretched back to the period's start. On "since
 * bought" each line starts on its own earliest purchase day, is measured from the average paid with buying fees, and
 * ends on the price its row shows, so its figure is the row's own.
 *
 * Null when no holding has two closes read. With closes read and no line to draw, `lines` is empty and `leftOut` says why.
 */
export function holdingLines(holdings: PortfolioHolding[], closes: ClosesBySymbol, audPerUsd: number | null, span: LineSpan): HoldingLines | null {
  const { rows, leftOut } = sized(holdings, audPerUsd);
  const leave = (row: Sized, reason: NotInLine) => void leftOut.push({ symbol: row.symbol, reason });
  const nothing = (): HoldingLines | null => (leftOut.every((row) => row.reason === 'closes') ? null : { span, days: [], lines: [], leftOut });
  const sinceBought = span === 'Bought';

  let read: Array<{ row: Sized; series: Closes }> = [];
  for (const row of rows) {
    const series = closes[row.symbol];
    if (!series || series.closes.length < 2) leave(row, 'closes');
    else if (sinceBought && row.bar) leave(row, row.bar);
    else if (sinceBought && daysApart(row.since!, series.dates[0]!) > NEAR_DAYS) leave(row, 'early');
    // Bought after the last close read: that close is of a day it was not held.
    else if (row.since && row.since > lastDay(series)) leave(row, daysApart(lastDay(series), row.since) > NEAR_DAYS ? 'closes' : 'new');
    else {
      const drawn = sinceBought ? toRowPrice(series, row) : series;
      if (row.since && row.since > lastDay(drawn)) leave(row, 'new');
      else read.push({ row, series: drawn });
    }
  }
  if (read.length === 0) return nothing();

  const end = read.map(({ series }) => lastDay(series)).reduce((latest, day) => (day > latest ? day : latest));
  let days: string[];
  if (sinceBought) {
    const first = read.map(({ row }) => row.since!).reduce((earliest, day) => (day < earliest ? day : earliest));
    days = [...new Set(read.flatMap(({ series }) => series.dates.filter((day) => day >= first && day <= end)))].sort();
  } else {
    const start = startOf(span, end);
    read = read.filter(({ row, series }) => tradedIn(series, start, end) || leave(row, 'closes'));
    days = periodDays(read.map(({ series }) => series), start, end);
  }

  const lines: HoldingLine[] = [];
  for (const { row, series } of read) {
    const values = along(series, days).map((value, place) => (row.since && days[place]! < row.since ? null : value));
    const made = changes(values, days, sinceBought ? row.paid / row.shares : undefined);
    // Over a period one close is no move: a share bought on the last day has nothing to show yet.
    if (!made || (!sinceBought && made.from === days[days.length - 1])) leave(row, 'new');
    else {
      const late = sinceBought || made.from === days[0] ? null : row.since && row.since > days[0]! ? 'bought' : 'listed';
      lines.push({ symbol: row.symbol, ...made, lastDayOpen: series.lastDayFinished === false, to: lastDay(series), late });
    }
  }
  if (lines.length > 0 && days.length > 1) return { span, days, lines, leftOut };
  // Bought on the last day read: there is one point and no line yet, which is not the same as prices that were not read.
  leftOut.push(...lines.map(({ symbol }) => ({ symbol, reason: 'new' as const })));
  return nothing();
}

export interface DayPush {
  symbol: string;
  /** This holding's part of the book's move on the day, in percentage points. */
  points: number;
  /** The same change in money, in the currency asked for, at the one rate used for the whole book. */
  money: number;
}

export interface DayPushes {
  /** The book's move on the day, in percent: the pushes added together. */
  totalPct: number;
  /** The same move in money: the pushes' money added together. */
  totalMoney: number;
  /** The largest lift first, the largest drag last. */
  pushes: DayPush[];
  /** Holdings with no move read, no price, or a currency with no rate here. They are not counted as unmoved. */
  leftOut: string[];
}

/**
 * What moved the book on the day: the same sum as the morning guide's line, over every holding with a rate.
 * `moveOf` is the day's percent the page already shows on a holding's row, so the two cannot disagree.
 * Each holding's move is over its own latest session, and one rate is used on both sides of it, so a
 * currency's own move on the day is not in these figures. Money is in `currency`, the one the page prints
 * the total in, and a book held in that currency alone needs no rate. Null when no holding has a move.
 */
export function dayPushes(holdings: PortfolioHolding[], moveOf: (holding: PortfolioHolding) => number | null, audPerUsd: number | null, currency = 'AUD'): DayPushes | null {
  const changes = new Map<string, number>();
  const leftOut: string[] = [];
  let before = 0;
  for (const holding of holdings) {
    const rate = rateInto(currencyOf(holding), currency, audPerUsd);
    const move = moveOf(holding);
    if (!isPriced(holding) || rate === null || move === null || !Number.isFinite(move) || move <= -100) {
      if (!leftOut.includes(holding.symbol)) leftOut.push(holding.symbol);
      continue;
    }
    const was = (holding.marketValue * rate) / (1 + move / 100);
    before += was;
    changes.set(holding.symbol, (changes.get(holding.symbol) ?? 0) + holding.marketValue * rate - was);
  }
  if (changes.size === 0 || !(before > 0)) return null;
  const pushes = [...changes].map(([symbol, change]) => ({ symbol, points: (change / before) * 100, money: change })).sort((a, b) => b.points - a.points || a.symbol.localeCompare(b.symbol));
  return {
    totalPct: pushes.reduce((sum, push) => sum + push.points, 0),
    totalMoney: pushes.reduce((sum, push) => sum + push.money, 0),
    pushes,
    leftOut: leftOut.filter((name) => !changes.has(name)),
  };
}

/**
 * A series' move over its latest session, from its last two closes. Null with under two.
 * `finished` is false when the source said that session was still trading, so the move is of the day so far.
 */
export function latestMove(series: Closes | null | undefined): { changePct: number; session: string; finished: boolean } | null {
  const count = series?.closes.length ?? 0;
  if (!series || count < 2) return null;
  const [was, now] = [series.closes[count - 2]!, series.closes[count - 1]!];
  return was > 0 ? { changePct: (now / was - 1) * 100, session: series.dates[count - 1]!, finished: series.lastDayFinished !== false } : null;
}

export interface TimeWeightedLine<Span extends HeldSpan = PeriodSpan> {
  span: Span;
  /** YYYY-MM-DD, oldest first: the last close on or before the period's start, then every day in it one of the holdings has a close on. */
  days: string[];
  /** Your holdings, one for each day: the change since `from`, in percent. Null before `from`. */
  points: Array<number | null>;
  /** The change on the last day. Null when the holdings were held on under two of the days: too short for a line. */
  changePct: number | null;
  /** The day both lines stand at 0%: the period's first day, or the first day a holding was held when that is later. Null when none was held by the last close. */
  from: string | null;
  /** The index over the same days, measured from `from` too, so the two lines cover the same days. Null when it was not read or there is no line. */
  index: { points: Array<number | null>; changePct: number } | null;
  /**
   * Holdings with a purchase not in the line, each once with why. A purchase with no day saved is left out (the
   * days it was held are not known), and so is a share count in doubt after a split, which would weigh it wrongly.
   * `partly` when another purchase of the same share is in the line.
   */
  leftOut: Array<LeftOutOfLine & { partly: boolean }>;
  /** True when the last point is of a day still trading as it was read: the day so far, not a close. */
  lastDayOpen: boolean;
}

/**
 * Your holdings over a period as ONE line, time weighted, with the index over the same days. Each day's move is
 * the move of what was held at the close before it, weighed by what each holding was worth then, and the days
 * are chained. A purchase counts from the close of the day it was made, so money put in never looks like a gain
 * and a share's move before it was bought is not in the line. This is the question for a week, a month and a year;
 * "since bought" is a different one (the same money in the index, `compareWithIndex`).
 *
 * A period that starts on a day nothing traded is measured from the last close on or before it (`periodDays`).
 * 'Held' starts on the earliest purchase day, or on the first close read when that is later.
 * Both lines end on the last day both have. An index a day behind would otherwise stand still while the shares moved,
 * and its missing day would read as your lead. One days behind is taken as not read.
 *
 * What it is not: shares sold in the period are not here, since only what is held now is known. Price moves only,
 * so a dividend is in neither line. Each share moves in its own currency and one rate weighs them, so a currency's
 * own move is not in it. Null when no holding has both a price and two closes read. With both and nothing to draw,
 * `changePct` is null and `leftOut` says why.
 */
export function timeWeightedLine<Span extends HeldSpan>(
  holdings: PortfolioHolding[],
  closes: ClosesBySymbol,
  indexRead: IndexSeries | null | undefined,
  audPerUsd: number | null,
  span: Span,
): TimeWeightedLine<Span> | null {
  const out: LeftOutOfLine[] = [];
  const leave = (holding: PortfolioHolding, reason: NotInLine) => {
    if (!out.some((row) => row.symbol === holding.symbol)) out.push({ symbol: holding.symbol, reason });
  };
  const known = holdings.filter((holding) => {
    const why: NotInLine | null = !isPriced(holding) || !(holding.quantity > 0) ? noWorth(holding)
      : !holding.purchaseDate ? 'date'
      : holding.splitCheck ? (holding.splitCheck === 'pending' ? 'checking' : 'split')
      : null;
    if (why) leave(holding, why);
    return why === null;
  });
  // A book in one currency needs no rate: every weight is in the same money.
  const oneCurrency = new Set(known.map(currencyOf)).size === 1;
  let read: Array<{ holding: PortfolioHolding; rate: number; series: Closes }> = [];
  for (const holding of known) {
    const rate = oneCurrency ? 1 : rateOf(currencyOf(holding), audPerUsd);
    const series = closes[holding.symbol];
    if (rate === null) leave(holding, 'rate');
    else if (!series || series.closes.length < 2) leave(holding, 'closes');
    else read.push({ holding, rate, series });
  }
  const nothing: TimeWeightedLine<Span> = { span, days: [], points: [], changePct: null, from: null, index: null, leftOut: out.map((row) => ({ ...row, partly: false })), lastDayOpen: false };
  if (read.length === 0) return out.every((row) => row.reason === 'closes' || row.reason === 'price' || row.reason === 'unclear') ? null : nothing;

  const newest = read.map(({ series }) => lastDay(series)).reduce((latest, day) => (day > latest ? day : latest));
  const index = indexRead && indexRead.closes.length > 1 && daysApart(lastDay(indexRead), newest) <= INDEX_BEHIND_DAYS ? indexRead : null;
  const end = index && lastDay(index) < newest ? lastDay(index) : newest;
  const bought = (holding: PortfolioHolding) => holding.purchaseDate!.slice(0, 10);
  const start = span === 'Held' ? read.map(({ holding }) => bought(holding)).reduce((first, day) => (day < first ? day : first)) : startOf(span as PeriodSpan, end);
  // Held since a day or two ago has not traded since and is new. Prices that stopped well before the purchase, or well
  // before the line's last day, were not read: the share would draw as a flat line at its old price.
  const priced = ({ holding, series }: (typeof read)[number]) =>
    span === 'Held' ? daysApart(lastDay(series), bought(holding)) <= NEAR_DAYS && daysApart(lastDay(series), end) <= NEAR_DAYS : tradedIn(series, start, end);
  read = read.filter((row) => priced(row) || leave(row.holding, 'closes'));
  const days = periodDays(read.map(({ series }) => series), start, end);
  const last = days.length - 1;

  // One a purchase: what it was worth at each close, and the day it was bought.
  const lots = read.map(({ holding, rate, series }) => ({
    holding,
    since: bought(holding),
    worth: along(series, days).map((close) => (close === null ? null : close * holding.quantity * rate)),
  }));
  type Lot = (typeof lots)[number];
  const heldAt = (lot: Lot, place: number) => lot.worth[place] !== null && lot.since <= days[place]!;

  const points: Array<number | null> = [];
  let level: number | null = null;
  let from: string | null = null;
  for (let place = 0; place <= last; place++) {
    if (level !== null) {
      // Only what was held at the close before moves the line today; a purchase today joins at today's close.
      let before = 0;
      let after = 0;
      for (const lot of lots) {
        if (!heldAt(lot, place - 1)) continue;
        before += lot.worth[place - 1]!;
        after += lot.worth[place]!;
      }
      if (before > 0) level *= after / before;
    } else if (lots.some((lot) => heldAt(lot, place))) {
      level = 1;
      from = days[place]!;
    }
    points.push(level === null ? null : (level - 1) * 100);
  }

  // A purchase has a move to show once it was held at the close before the last day.
  const moved = (lot: Lot) => last > 0 && heldAt(lot, last - 1);
  const inLine = lots.filter(moved);
  // A later purchase of a share already in the line joins at its own close, so only a share wholly new is named.
  for (const lot of lots) if (!inLine.some((other) => other.holding.symbol === lot.holding.symbol)) leave(lot.holding, 'new');
  const changePct = inLine.length > 0 ? points[last]! : null;

  const place = from === null ? -1 : days.indexOf(from);
  const indexAlong = index && changePct !== null ? along(index, days) : null;
  const base = indexAlong?.[place] ?? null;
  const indexPoints = indexAlong && base ? indexAlong.map((value, at) => (at < place || value === null ? null : (value / base - 1) * 100)) : null;
  const indexChange = indexPoints?.[last] ?? null;

  return {
    span,
    days,
    points,
    changePct,
    from,
    index: indexPoints && indexChange !== null ? { points: indexPoints, changePct: indexChange } : null,
    leftOut: out.map((row) => ({ ...row, partly: inLine.some((lot) => lot.holding.symbol === row.symbol) })),
    lastDayOpen: read.some(({ series }) => series.lastDayFinished === false && lastDay(series) === end),
  };
}
