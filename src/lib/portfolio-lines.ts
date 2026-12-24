/**
 * What Portfolio's pictures read: each holding's daily closes over the chosen period as a change from the
 * period's start, an index over the same days, and each holding's push on the day. Figures only: the screen
 * draws them, and nothing here says what to do. Every change is in the share's own currency, so no exchange
 * rate moves a line; a rate is used only to order holdings by size and to weigh them against each other.
 */
import type { IndexSeries } from '@/lib/portfolio-frame';
import { currencyOf, hasCost, isPriced } from '@/lib/portfolio-totals';
import type { ClosesRange } from '@/lib/market/daily-closes';
import type { PortfolioHolding } from '@/types/scanner';

/** Daily closes as /api/holdings/closes sends them. An index series carries no word on its last day. */
type Closes = IndexSeries & { lastDayFinished?: boolean };
export type ClosesBySymbol = Record<string, Closes | null | undefined>;

/** The one period switch (visual standard v3, 24 Dec 2026): a week, a month, a year, or since each share was bought. */
export const LINE_SPANS = ['1W', '1M', '1Y', 'Bought'] as const;
export type LineSpan = (typeof LINE_SPANS)[number];

/** How far back the closes must reach for a period. A year covers the three fixed ones. */
export const rangeFor = (span: LineSpan): ClosesRange => (span === 'Bought' ? '5y' : '1y');

export interface ChangeLine {
  /** One for each day asked for: the change from `base`, in percent. Null before the line starts. */
  points: Array<number | null>;
  /** The change on the last day. */
  changePct: number;
  /** The price 0% stands for: the close on the period's first day, or the average price paid on "since bought". */
  base: number;
}

export interface HoldingLine extends ChangeLine {
  symbol: string;
  /**
   * True when the line's last point is a day still trading as it was read: the latest trade, not yet a close.
   * The price on the holding's row can be newer than it, so the screen says the line is of the day so far.
   */
  lastDayOpen: boolean;
}

export interface HoldingLines {
  span: LineSpan;
  /** YYYY-MM-DD, oldest first: every day one of the holdings has a close on. */
  days: string[];
  /** One a holding, the largest first. */
  lines: HoldingLine[];
  /** Holdings with no line: no price, a currency with no rate here, no close inside the period, or on "since bought" no purchase day or cost saved. */
  leftOut: string[];
}

/** The day that long before another. A day the earlier month does not have becomes that month's last day. */
function startOf(span: Exclude<LineSpan, 'Bought'>, end: string): string {
  const [year, month, date] = end.split('-').map(Number) as [number, number, number];
  if (span === '1W') return new Date(Date.UTC(year, month - 1, date - 7)).toISOString().slice(0, 10);
  const back = new Date(Date.UTC(year, month - 1 - (span === '1M' ? 1 : 12), date));
  if (back.getUTCDate() !== date) back.setUTCDate(0);
  return back.toISOString().slice(0, 10);
}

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
function changes(values: Array<number | null>, given?: number): ChangeLine | null {
  const base = given ?? values.find((value): value is number => value !== null && value > 0);
  if (base === undefined || !(base > 0)) return null;
  const points = values.map((value) => (value === null ? null : (value / base - 1) * 100));
  const changePct = points[points.length - 1];
  return typeof changePct === 'number' ? { points, changePct, base } : null;
}

/** An index over the days a picture draws, as a change from the first of them. Null when it was not read. */
export function indexLine(series: IndexSeries | null | undefined, days: string[]): ChangeLine | null {
  return series && series.closes.length > 1 && days.length > 1 ? changes(along(series, days)) : null;
}

interface Sized {
  symbol: string;
  /** Worth now in Australian dollars, for the order. */
  aud: number;
  shares: number;
  paid: number;
  /** The earliest purchase day. Null when a lot has none saved, or no cost, or its share count is in doubt. */
  since: string | null;
  dated: boolean;
}

const rateOf = (currency: string, audPerUsd: number | null): number | null => (currency === 'AUD' ? 1 : currency === 'USD' ? audPerUsd : null);

/** One entry a name, lots added together. A lot with no price or no rate adds nothing; a name with none is left out. */
function sized(holdings: PortfolioHolding[], audPerUsd: number | null): { rows: Sized[]; leftOut: string[] } {
  const rows = new Map<string, Sized>();
  const names: string[] = [];
  for (const holding of holdings) {
    if (!names.includes(holding.symbol)) names.push(holding.symbol);
    const rate = rateOf(currencyOf(holding), audPerUsd);
    if (!isPriced(holding) || rate === null || !(holding.quantity > 0)) continue;
    const row: Sized = rows.get(holding.symbol) ?? { symbol: holding.symbol, aud: 0, shares: 0, paid: 0, since: null, dated: true };
    row.aud += holding.marketValue * rate;
    row.shares += holding.quantity;
    row.paid += holding.averagePrice * holding.quantity;
    if (!holding.purchaseDate || !hasCost(holding) || holding.splitCheck) row.dated = false;
    else if (!row.since || holding.purchaseDate < row.since) row.since = holding.purchaseDate;
    rows.set(holding.symbol, row);
  }
  return { rows: [...rows.values()].sort((a, b) => b.aud - a.aud || a.symbol.localeCompare(b.symbol)), leftOut: names.filter((name) => !rows.has(name)) };
}

/**
 * One line a holding for the chosen period, for its small chart. A week, a month and a year end on the latest
 * close any holding has and start that long before it; each line is the share's own price over those days, not
 * the reader's return on it, so a share bought last month still draws a year. On "since bought" each line starts
 * on its own earliest purchase day and is measured from the average price paid. Null when no holding can be drawn.
 */
export function holdingLines(holdings: PortfolioHolding[], closes: ClosesBySymbol, audPerUsd: number | null, span: LineSpan): HoldingLines | null {
  const { rows, leftOut } = sized(holdings, audPerUsd);
  const read = rows.filter((row) => (closes[row.symbol]?.closes.length ?? 0) > 1 && (span !== 'Bought' || (row.dated && row.since !== null)));
  leftOut.push(...rows.filter((row) => !read.includes(row)).map((row) => row.symbol));
  if (read.length === 0) return null;

  const seriesOf = (row: Sized) => closes[row.symbol]!;
  const end = read.map((row) => seriesOf(row).dates[seriesOf(row).dates.length - 1]!).reduce((latest, day) => (day > latest ? day : latest));
  const startFor = (row: Sized) => (span === 'Bought' ? row.since! : startOf(span, end));
  const first = read.map(startFor).reduce((earliest, day) => (day < earliest ? day : earliest));
  const days = [...new Set(read.flatMap((row) => seriesOf(row).dates.filter((day) => day >= first && day <= end)))].sort();
  if (days.length < 2) return null;

  const lines: HoldingLine[] = [];
  for (const row of read) {
    const start = startFor(row);
    // A share with no close inside its period would draw as a flat line at its old price.
    const inside = seriesOf(row).dates.some((day) => day >= start && day <= end);
    const values = along(seriesOf(row), days).map((value, place) => (days[place]! < start ? null : value));
    const made = inside ? changes(values, span === 'Bought' ? row.paid / row.shares : undefined) : null;
    if (made) lines.push({ symbol: row.symbol, ...made, lastDayOpen: seriesOf(row).lastDayFinished === false });
    else leftOut.push(row.symbol);
  }
  return lines.length ? { span, days, lines, leftOut } : null;
}

export interface DayPush {
  symbol: string;
  /** This holding's part of the book's move on the day, in percentage points. */
  points: number;
  /** The same change in Australian dollars, at the one rate used for the whole book. */
  aud: number;
}

export interface DayPushes {
  /** The book's move on the day, in percent: the pushes added together. */
  totalPct: number;
  /** The same move in Australian dollars: the pushes' dollars added together. */
  totalAud: number;
  /** The largest lift first, the largest drag last. */
  pushes: DayPush[];
  /** Holdings with no move read, no price, or a currency with no rate here. They are not counted as unmoved. */
  leftOut: string[];
}

/**
 * What moved the book on the day: the same sum as the morning guide's line, over every holding with a rate.
 * `moveOf` is the day's percent the page already shows on a holding's row, so the two cannot disagree.
 * Each holding's move is over its own latest session, and one rate is used on both sides of it, so a
 * currency's own move on the day is not in these figures. Null when no holding has a move.
 */
export function dayPushes(holdings: PortfolioHolding[], moveOf: (holding: PortfolioHolding) => number | null, audPerUsd: number | null): DayPushes | null {
  const changes = new Map<string, number>();
  const leftOut: string[] = [];
  let before = 0;
  for (const holding of holdings) {
    const rate = rateOf(currencyOf(holding), audPerUsd);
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
  const pushes = [...changes].map(([symbol, change]) => ({ symbol, points: (change / before) * 100, aud: change })).sort((a, b) => b.points - a.points || a.symbol.localeCompare(b.symbol));
  return {
    totalPct: pushes.reduce((sum, push) => sum + push.points, 0),
    totalAud: pushes.reduce((sum, push) => sum + push.aud, 0),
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
