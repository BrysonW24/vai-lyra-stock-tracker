/**
 * Is it the stock, or is everything rising? A stock set against its own sector and its market's index
 * (mockups/chart-relative-strength-v3.html). Pure: it reads no clock and asks for nothing.
 *
 * The sum is (1 + the stock's move) / (1 + the other's move) - 1, so +28.4% beside +17.2% is 9.6% ahead and not 11.2.
 * Every figure is from finished days both have, and every figure in one view is measured between the same two days.
 */
import { finished, footDay, monthsBefore, placeAt, type Closes } from '@/components/tickers/how-it-is-doing';
import { relativeStrength } from '@/lib/market/sector-line';

export const LEAD_SPANS = ['3M', '6M', '1Y'] as const;
export type LeadSpan = (typeof LEAD_SPANS)[number];
const MONTHS: Record<LeadSpan, number> = { '3M': 3, '6M': 6, '1Y': 12 };
const DAY_MS = 86_400_000;

export type Tone = 'up' | 'down' | 'flat';

export interface LeadView {
  /** Null for a stock with under three months of prices: one view of every day there is. */
  span: LeadSpan | null;
  /** "Ahead of the technology fund". */
  label: string;
  /** "+9.6%". */
  figure: string;
  tone: Tone;
  /** "over 6 months", or "4 days of prices so far". */
  over: string;
  /** "Did better in 3 of the 6 months". Null without a span. */
  better: string | null;
  /** Percent ahead (above nought) or behind on each shared day; the first is 0. */
  points: number[];
  days: string[];
  /** The last day drawn (YYYY-MM-DD). */
  through: string;
  heard: string;
  /** Oldest first, each named by the last day in it: "To 23 Jul". Empty without a span. */
  months: Array<{ name: string; value: number; text: string }>;
  eachTitle: string;
  /** The stock, its sector and its index, each on its own over the same days. One with no figure keeps its row and says what is missing. */
  each: Array<{ name: string; text: string; tone: Tone; missing?: string }>;
}

export interface LeadSide {
  id: 'sector' | 'index';
  /** On the switch: "Technology", "ASX health", "S&P 500". */
  tab: string;
  /** Shortest first. */
  views: LeadView[];
  /** Its prices did not come back: nothing is known, so nothing is drawn. */
  unread: boolean;
}

export interface SideInput {
  id: LeadSide['id'];
  tab: string;
  /** After "Ahead of": "the technology fund", "the ASX health index", "the S&P 500". */
  against: string;
  /** In the list of each on its own: "Technology sector fund (XLK)". */
  name: string;
  closes: Closes | null;
}

/** One decimal, and never a minus on a nought. */
const one = (value: number) => Math.round(value * 10) / 10 || 0;
const toneOf = (shown: number): Tone => (shown > 0 ? 'up' : shown < 0 ? 'down' : 'flat');
const written = (shown: number) => `${shown > 0 ? '+' : ''}${shown.toFixed(1)}%`;
const byDay = (series: Closes) => {
  const { dates, closes } = finished(series);
  return new Map(dates.map((day, place) => [day, closes[place]!] as const));
};

function viewOf(span: LeadSpan | null, symbol: string, stock: Closes, side: SideInput & { closes: Closes }, all: readonly SideInput[], shared: string[]): LeadView | null {
  const to = shared[shared.length - 1]!;
  const start = span ? placeAt(shared, monthsBefore(to, MONTHS[span])) : 0;
  if (start < 0) return null;
  const from = shared[start]!;
  const points = relativeStrength(stock, side.closes, from).map(({ value }) => Math.round((value - 100) * 100) / 100 || 0);
  if (points.length < 2) return null;
  const mine = byDay(stock);
  const theirs = byDay(side.closes);
  const lead = (first: string, last: string) => one(((mine.get(last)! / mine.get(first)!) / (theirs.get(last)! / theirs.get(first)!) - 1) * 100);
  const total = lead(from, to);

  const months = Array.from({ length: span ? MONTHS[span] : 0 }, (_, place) => MONTHS[span!] - place).flatMap((back) => {
    const first = shared[placeAt(shared, monthsBefore(to, back))]!;
    const last = shared[placeAt(shared, monthsBefore(to, back - 1))]!;
    // A share suspended for the whole month: there is no month to measure, so none is listed or counted.
    if (first === last) return [];
    const value = lead(first, last);
    return [{ name: `To ${footDay(last, false, false)}`, value, text: written(value) }];
  });
  const wins = months.filter(({ value }) => value > 0).length;
  const over = span ? (span === '1Y' ? 'over a year' : `over ${MONTHS[span]} months`) : `${points.length} days of prices so far`;
  const better = span ? `Did better in ${wins} of the ${months.length} month${months.length === 1 ? '' : 's'}${months.length < MONTHS[span] ? ' it traded in' : ''}` : null;

  const own = (name: string, series: Closes | null): LeadView['each'][number] => {
    if (!series) return { name, text: 'No figure', tone: 'flat', missing: 'Its prices did not load' };
    const closes = byDay(series);
    const [first, last] = [closes.get(from), closes.get(to)];
    if (!first || !last) return { name, text: 'No figure', tone: 'flat', missing: `No price for ${footDay(first ? to : from, crossesYear, false)}` };
    const shown = one((last / first - 1) * 100);
    return { name, text: written(shown), tone: toneOf(shown) };
  };
  const crossesYear = from.slice(0, 4) !== to.slice(0, 4);
  const foot = shared.slice(start);
  const middle = foot[Math.floor((foot.length - 1) / 2)]!;
  const byMonth = span === '1Y';
  const ends = [footDay(from, crossesYear, byMonth), footDay(to, false, byMonth)];
  const words = total > 0 ? `Ahead of ${side.against}` : total < 0 ? `Behind ${side.against}` : `Level with ${side.against}`;
  return {
    span,
    label: words,
    figure: written(total),
    tone: toneOf(total),
    over,
    better,
    points,
    // Under a month there is no room to need a middle day.
    days: foot.length > 20 ? [ends[0]!, footDay(middle, false, byMonth), ends[1]!] : ends,
    through: to,
    heard: `${symbol} is ${total === 0 ? 'level with' : `${Math.abs(total).toFixed(1)}% ${total > 0 ? 'ahead of' : 'behind'}`} ${side.against}, ${over}.${better ? ` ${better}.` : ''}`,
    months,
    eachTitle: `Each on its own, ${span ? (span === '1Y' ? '1 year' : `${MONTHS[span]} months`) : 'so far'}`,
    each: [own(symbol, stock), ...all.map((other) => own(other.name, other.closes))],
  };
}

/**
 * The stock against each line it is given, in the switch's order. A line that stops more than a week short of the stock is
 * a broken read, and so is one that does not go back three months when the stock does: it would pass for a new listing.
 */
export function leadSides(symbol: string, stock: Closes, sides: readonly SideInput[]): LeadSide[] {
  const own = finished(stock).dates;
  const last = own.at(-1);
  const read = sides.map((side) => {
    const line = side.closes ? finished(side.closes).dates : [];
    const end = line.at(-1);
    if (!end) return { ...side, closes: null };
    if (!last) return side;
    const from = monthsBefore(end < last ? end : last, MONTHS['3M']);
    const broken = Date.parse(last) - Date.parse(end) > 7 * DAY_MS || (placeAt(own, from) >= 0 && placeAt(line, from) < 0);
    return broken ? { ...side, closes: null } : side;
  });
  return read.map((side) => {
    const { id, tab, closes } = side;
    if (!closes) return { id, tab, views: [], unread: true };
    const shared = relativeStrength(stock, closes).map(({ date }) => date);
    if (shared.length < 2) return { id, tab, views: [], unread: false };
    const view = (span: LeadSpan | null) => viewOf(span, symbol, stock, { ...side, closes }, read, shared);
    const spans = LEAD_SPANS.map(view).filter((found): found is LeadView => found !== null);
    const soFar = spans.length === 0 ? view(null) : null;
    return { id, tab, views: soFar ? [soFar] : spans, unread: false };
  });
}
