/**
 * "How it is doing" on the stock page (mockups/ticker-v3.html): a stock's change over a span, beside the index of
 * its own market. Figures only: it says what happened, never why, and never what to do.
 *
 * Both lines are finished daily closes. They end on the last day both have, because reads are kept for hours and
 * the index can sit a day behind the stock. A span is measured from the close on its first day, or the last close
 * before it, so the series must reach back past that day: a one-year read starts a day too late, which is why
 * the page asks for the five-year one.
 */
export const SPANS = ['1M', '3M', '1Y'] as const;
export type Span = (typeof SPANS)[number];

const MONTHS: Record<Span, number> = { '1M': 1, '3M': 3, '1Y': 12 };
const WORDS: Record<Span, string> = { '1M': 'Past month', '3M': 'Past 3 months', '1Y': 'Past year' };
const HEARD: Record<Span, string> = { '1M': 'over the past month', '3M': 'over the past 3 months', '1Y': 'over the past year' };
export const MONTH_WORDS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * The index a stock is set beside: the ASX 200 for an Australian listing, the S&P 500 for a US one. Null for a
 * listing anywhere else, which is then drawn alone: an index in another currency would not be a fair line.
 */
export function indexFor(symbol: string): { symbol: string; name: string } | null {
  const upper = symbol.trim().toUpperCase();
  if (/^[A-Z0-9-]{1,9}\.AX$/.test(upper)) return { symbol: '^AXJO', name: 'ASX 200' };
  // A US ticker, with or without a share class (BRK.B, BRK-B). A longer suffix is another exchange.
  if (/^[A-Z]{1,5}([.-][A-C])?$/.test(upper)) return { symbol: '^GSPC', name: 'S&P 500' };
  return null;
}

/** Daily closes, oldest first, with whether the last one is a finished day's. */
export interface Closes {
  dates: string[];
  closes: number[];
  lastDayFinished: boolean;
}

/** One span, ready to draw. Every figure is already the text or the number the card shows. */
export interface DoingView {
  span: Span;
  /** The small label over the figure: "Past year". */
  label: string;
  /** The stock's change over the span, as printed: "+38%". */
  figure: string;
  /** The index beside it: "S&P 500 +11%, so 27 points ahead". Null when the index was not read that far. */
  against: string | null;
  /** The stock's change from the first close, one figure per trading day; the first is 0. */
  own: number[];
  /** The index's change on the same days; null on a day it has no close. Null when it was not read that far. */
  index: Array<number | null> | null;
  /** Three dates along the foot: the first day, the middle one and the last. */
  days: string[];
  /** The last close drawn (YYYY-MM-DD), so the card can say how far its figures go. */
  through: string;
  /** What a screen reader hears for the chart. */
  heard: string;
}

const signed = (value: number) => `${value > 0 ? '+' : ''}${value}%`;
/** Whole percent, with no minus on a nought. */
const whole = (value: number) => Math.round(value) || 0;
const two = (value: number) => Math.round(value * 100) / 100 || 0;

/** The finished closes only: a day still trading has a latest trade, not a close. */
export function finished(series: Closes): { dates: string[]; closes: number[] } {
  const drop = series.lastDayFinished ? 0 : 1;
  return { dates: series.dates.slice(0, series.dates.length - drop), closes: series.closes.slice(0, series.closes.length - drop) };
}

/** The same day of the month, that many months earlier; the month's last day when it has no such day. */
export function monthsBefore(day: string, months: number): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const first = new Date(Date.UTC(year, month - 1 - months, 1));
  const lastOfMonth = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(date, lastOfMonth));
  return first.toISOString().slice(0, 10);
}

/** The place of the close on that day, or of the last one before it. -1 when the series starts later. */
export function placeAt(dates: string[], day: string): number {
  let found = -1;
  for (let i = 0; i < dates.length && dates[i]! <= day; i += 1) found = i;
  return found;
}

export function footDay(day: string, withYear: boolean, byMonth: boolean): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const name = MONTH_WORDS[month - 1]!;
  if (byMonth) return withYear ? `${name} ${year}` : name;
  return withYear ? `${date} ${name} ${year}` : `${date} ${name}`;
}

/**
 * One span of the stock against its index. Null when the stock has no finished close on or before the span's first
 * day (it listed later), or under two closes in the span: that span is then not offered.
 */
export function doingOver(span: Span, symbol: string, ownRead: Closes, indexName: string, indexRead: Closes | null): DoingView | null {
  const own = finished(ownRead);
  if (own.dates.length < 2) return null;
  const lastOwn = own.dates[own.dates.length - 1]!;
  let index = indexRead ? finished(indexRead) : null;
  const lastIndex = index?.dates[index.dates.length - 1];
  // An index that stops more than a week short is a broken read, not a day behind: the stock is then shown alone.
  if (!lastIndex || Date.parse(lastOwn) - Date.parse(lastIndex) > 7 * 86_400_000) index = null;
  // The last day both have.
  const to = index && lastIndex && lastIndex < lastOwn ? lastIndex : lastOwn;
  const end = placeAt(own.dates, to);
  const from = monthsBefore(to, MONTHS[span]);
  const start = placeAt(own.dates, from);
  if (start < 0 || end - start < 1) return null;
  const base = own.closes[start]!;
  if (!(base > 0)) return null;
  const dates = own.dates.slice(start, end + 1);
  const ownLine = own.closes.slice(start, end + 1).map((close) => two((close / base - 1) * 100));

  let indexLine: Array<number | null> | null = null;
  if (index) {
    const indexStart = placeAt(index.dates, from);
    const indexBase = indexStart >= 0 ? index.closes[indexStart]! : 0;
    if (indexBase > 0) {
      const closeOn = new Map(index.dates.map((day, place) => [day, index.closes[place]!]));
      indexLine = dates.map((day, place) => {
        // The first point is the index's own starting close, on whichever day that was.
        const close = place === 0 ? indexBase : closeOn.get(day);
        return close === undefined ? null : two((close / indexBase - 1) * 100);
      });
      // The index must end where the stock does, or the two figures would be for different days.
      if (indexLine[indexLine.length - 1] === null) indexLine = null;
    }
  }

  // Rounded once: the gap is worked out from the two figures as printed, so the line adds up on the screen.
  const ownPct = whole(ownLine[ownLine.length - 1]!);
  const indexPct = indexLine ? whole(indexLine[indexLine.length - 1]!) : null;
  const gap = indexPct === null ? null : ownPct - indexPct;
  const against =
    indexPct === null || gap === null
      ? null
      : `${indexName} ${signed(indexPct)}, so ${gap === 0 ? 'level with it' : `${Math.abs(gap)} ${Math.abs(gap) === 1 ? 'point' : 'points'} ${gap > 0 ? 'ahead' : 'behind'}`}`;

  const first = dates[0]!;
  const last = dates[dates.length - 1]!;
  const middle = dates[Math.floor((dates.length - 1) / 2)]!;
  const byMonth = span === '1Y';
  const crossesYear = first.slice(0, 4) !== last.slice(0, 4);
  return {
    span,
    label: WORDS[span],
    figure: signed(ownPct),
    against,
    own: ownLine,
    index: indexLine,
    days: [footDay(first, crossesYear, byMonth), footDay(middle, false, byMonth), footDay(last, false, byMonth)],
    through: last,
    heard: `${symbol} ${signed(ownPct)} ${HEARD[span]}${indexPct === null ? '' : `, ${indexName} ${signed(indexPct)}`}.`,
  };
}

/** Every span the stock's closes reach back far enough for, shortest first, as the switch lists them. */
export function doingViews(symbol: string, own: Closes, indexName: string, index: Closes | null): DoingView[] {
  return SPANS.map((span) => doingOver(span, symbol, own, indexName, index)).filter((view): view is DoingView => view !== null);
}
