/**
 * The candles on the stock page (mockups/chart-candles-v3.html): one bar a day over one and three months, one bar a
 * week over a year. Pure: it reads no clock and fetches nothing.
 *
 * - A bar needs its open, high and low. A day without them keeps its place and has no bar, and the card counts it
 *   out loud. A week is only as good as its days, so a week with such a day has no bar either.
 * - A day still trading is the day so far, and is said to be.
 * - No pattern names: Lyra has not tested them.
 */
import { MONTH_WORDS, monthsBefore, SPANS, type Span } from '@/components/tickers/how-it-is-doing';
import type { NumberedDot } from '@/components/tickers/numbered-dots';
import { formatSessionDay } from '@/lib/format';
import { sessionDayWords } from '@/lib/local-day';
import type { DayBar, DayBarsRead } from '@/lib/market/day-bars';
import { moneyNamed } from '@/lib/money-named';

/** One place along the chart: a day, or a week. */
export interface CandleSlot {
  /** The first and last sessions in it (YYYY-MM-DD). A day has the same one twice. */
  from: string;
  to: string;
  /** "Tue 1 Dec", or "Week of 1 Dec". */
  name: string;
  /** Null when any of its days came without them: there is then no bar to draw. */
  range: { open: number; high: number; low: number } | null;
  close: number;
  shares: number | null;
  /** Percent from the close before it. Null when there is none. */
  change: number | null;
  /** True for a day or week that has not ended: its figures are the ones so far. */
  soFar: boolean;
}

export interface CandlePin {
  at: number;
  number: number;
  title: string;
  detail: string;
}

export interface CandleView {
  span: Span;
  each: 'day' | 'week';
  slots: CandleSlot[];
  /** Under the price: "Each bar is 1 day". */
  note: string;
  /** Dates along the foot. */
  days: string[];
  /** Said under the chart when bars are missing. Null when every place has one. */
  missing: string | null;
  /** The middle figure of the shares traded a day or a week, over the finished ones. Null under three of them. */
  usual: { label: string; shares: number } | null;
  pins: CandlePin[];
}

export type Candles =
  | {
      status: 'read';
      currency: string;
      price: string;
      /** "+1.8% today", with which way it went. Null when there is no close before it. */
      change: { text: string; tone: Tone } | null;
      /** Shortest first. Empty when no day came with its open, high and low. */
      views: CandleView[];
      /** The last day drawn, and whether it has ended. */
      through: string;
      soFar: boolean;
    }
  /** The source did not answer: nothing is known, so nothing is drawn. */
  | { status: 'unread' };

export type Tone = 'up' | 'down' | 'flat';

const MONTHS_BACK: Record<Span, number> = { '1M': 1, '3M': 3, '1Y': 12 };
const DAY_MS = 86_400_000;

/** A price in its own currency, with enough places that a share at 4.5 cents is not written as 5. Without the currency's name when Lyra cannot tell it. */
export function priceWords(value: number, currency: string): string {
  const known = /^[A-Z]{3}$/.test(currency);
  if (value > 0 && value < 1) {
    const places = Math.min(12, Math.max(2, 2 - Math.floor(Math.log10(value))));
    const figure = (digits: Intl.NumberFormatOptions) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: places, ...digits });
    return known ? `${currency === 'USD' ? 'US' : ''}${figure({ style: 'currency', currency })}` : figure({});
  }
  return known ? moneyNamed(value, currency) : value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** "299m", "1.7bn", "850k", "412". Rounded first and the unit picked after, so 999,600 is "1m" and never "1000k". */
export function sharesWords(count: number): string {
  const sized = (value: number, unit: string) => `${value < 9.95 ? value.toFixed(1).replace(/\.0$/, '') : String(Math.round(value))}${unit}`;
  if (count >= 999_500_000) return sized(count / 1_000_000_000, 'bn');
  if (count >= 999_500) return sized(count / 1_000_000, 'm');
  if (count >= 1_000) return `${Math.round(count / 1_000)}k`;
  return String(Math.round(count));
}

/** "+2.5%", with no sign on a nought. */
export function changeWords(change: number): { text: string; tone: Tone } {
  const shown = Math.round(change * 10) / 10 || 0;
  return { text: `${shown > 0 ? '+' : ''}${shown.toFixed(1)}%`, tone: shown > 0 ? 'up' : shown < 0 ? 'down' : 'flat' };
}

/** "1 Dec": a day with no weekday. */
const plainDay = (day: string) => formatSessionDay(day).replace(/^\S+ /, '');
const percent = (close: number, before: number | undefined) => (before !== undefined && before > 0 ? (close / before - 1) * 100 : null);

/** The Monday of a day's week. */
export function mondayOf(day: string): string {
  const at = Date.parse(`${day}T00:00:00Z`);
  return new Date(at - ((new Date(at).getUTCDay() + 6) % 7) * DAY_MS).toISOString().slice(0, 10);
}

function daySlots(days: readonly DayBar[], lastDayFinished: boolean): CandleSlot[] {
  return days.map((day, place) => ({
    from: day.date,
    to: day.date,
    name: formatSessionDay(day.date),
    range: day.range,
    close: day.close,
    shares: day.sharesTraded,
    change: percent(day.close, days[place - 1]?.close),
    soFar: !lastDayFinished && place === days.length - 1,
  }));
}

/**
 * The days in weeks, Monday first. The first week is left out when the days start partway through it and the stock was
 * already trading: its open would be a Wednesday's. The last week has not ended until a Friday has closed, so a week
 * cut short by a holiday reads "so far" until the next one starts.
 */
export function weekSlots(days: readonly DayBar[], lastDayFinished: boolean, firstTraded: string | null): CandleSlot[] {
  const weeks = new Map<string, DayBar[]>();
  for (const day of days) {
    const monday = mondayOf(day.date);
    weeks.set(monday, [...(weeks.get(monday) ?? []), day]);
  }
  // Friday is four days after Monday. A coin trades on, so its week ends on the Sunday.
  const ends = days.some((day) => [0, 6].includes(new Date(`${day.date}T00:00:00Z`).getUTCDay())) ? 6 : 4;
  const all = [...weeks.entries()].map(([monday, inWeek], place, list): CandleSlot => {
    const first = inWeek[0]!;
    const last = inWeek[inWeek.length - 1]!;
    const ranges = inWeek.flatMap((day) => (day.range ? [day.range] : []));
    const shares = inWeek.flatMap((day) => (day.sharesTraded === null ? [] : [day.sharesTraded]));
    const newest = place === list.length - 1;
    const ended = Date.parse(last.date) - Date.parse(monday) >= ends * DAY_MS && lastDayFinished;
    return {
      from: first.date,
      to: last.date,
      name: `Week of ${plainDay(monday)}`,
      range: ranges.length === inWeek.length ? { open: ranges[0]!.open, high: Math.max(...ranges.map((range) => range.high)), low: Math.min(...ranges.map((range) => range.low)) } : null,
      close: last.close,
      shares: shares.length === inWeek.length ? shares.reduce((sum, count) => sum + count, 0) : null,
      change: percent(last.close, list[place - 1]?.[1].at(-1)?.close),
      soFar: newest && !ended,
    };
  });
  const start = days[0]?.date;
  const cutShort = start !== undefined && start > mondayOf(start) && !(firstTraded !== null && firstTraded >= start);
  return cutShort ? all.slice(1) : all;
}

function middle(counts: number[]): number {
  const sorted = [...counts].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2;
}

/** Three dates along the foot, or the two ends when there are only a few bars. */
function footDays(slots: readonly CandleSlot[], span: Span): string[] {
  const first = slots[0]!;
  const last = slots[slots.length - 1]!;
  const month = (day: string) => MONTH_WORDS[Number(day.slice(5, 7)) - 1]!;
  const words = span === '1Y' ? (day: string) => month(day) : plainDay;
  const start = span === '1Y' ? `${month(first.from)} ${first.from.slice(0, 4)}` : words(first.from);
  if (slots.length === 1) return [start];
  if (slots.length < 8) return [start, words(last.to)];
  return [start, words(slots[Math.floor((slots.length - 1) / 2)]!.from), words(last.to)];
}

function missingWords(slots: readonly CandleSlot[], each: 'day' | 'week'): string | null {
  const gone = slots.filter((slot) => slot.range === null);
  if (gone.length === 0) return null;
  const which = gone.length === 1 ? (each === 'day' ? gone[0]!.name : `The ${gone[0]!.name.replace('Week', 'week')}`) : `${gone.length} ${each}s`;
  return `${which} ${gone.length === 1 ? 'has' : 'have'} no bar: the open, high and low did not come.`;
}

function viewOf(span: Span, slots: CandleSlot[], each: 'day' | 'week', note: string, dots: readonly NumberedDot[]): CandleView {
  const traded = slots.flatMap((slot) => (slot.shares === null || slot.soFar ? [] : [slot.shares]));
  return {
    span,
    each,
    slots,
    note,
    days: footDays(slots, span),
    missing: missingWords(slots, each),
    usual: traded.length >= 3 ? { label: span === '1M' ? 'Usual this month' : each === 'week' ? 'Usual week' : 'Usual', shares: middle(traded) } : null,
    pins: dots.flatMap(({ number, session, title, detail }) => {
      const at = slots.findIndex((slot) => slot.from <= session && session <= slot.to);
      return at < 0 ? [] : [{ at, number, title, detail }];
    }),
  };
}

/**
 * Everything the candles side of the card shows, from one year of days. Three months is offered once the prices go
 * back past one, and a year once they go back past three. `now` is only for the word after the change.
 */
export function candlesFrom(read: DayBarsRead, dots: readonly NumberedDot[] = [], now: Date = new Date()): Candles {
  if (read.status === 'unread') return { status: 'unread' };
  if (read.status === 'none') return { status: 'read', currency: 'unknown', price: '', change: null, views: [], through: '', soFar: false };
  const { days, currency, firstTraded, lastDayFinished } = read;
  const last = days[days.length - 1]!;
  const move = percent(last.close, days[days.length - 2]?.close);
  const words = move === null ? null : changeWords(move);
  const oldest = days[0]!.date;
  const daily = daySlots(days, lastDayFinished);
  const from = (span: Span) => monthsBefore(last.date, MONTHS_BACK[span]);
  const views = SPANS.flatMap((span): CandleView[] => {
    if (span === '1Y') {
      if (oldest >= from('3M')) return [];
      const weeks = weekSlots(days, lastDayFinished, firstTraded);
      return weeks.length > 0 ? [viewOf(span, weeks, 'week', 'Each bar is 1 week', dots)] : [];
    }
    if (span === '3M' && oldest >= from('1M')) return [];
    const slots = daily.filter((slot) => slot.from >= from(span));
    const short = span === '1M' && oldest > from('1M');
    return [viewOf(span, slots, 'day', short ? `${slots.length} ${slots.length === 1 ? 'day' : 'days'} of prices so far, 1 bar a day` : 'Each bar is 1 day', dots)];
  });
  return {
    status: 'read',
    currency,
    price: priceWords(last.close, currency),
    change: words && { text: `${words.text} ${lastDayFinished ? `on ${sessionDayWords(last.date, now)}` : 'today'}`, tone: words.tone },
    views: views.some((view) => view.slots.some((slot) => slot.range !== null)) ? views : [],
    through: last.date,
    soFar: !lastDayFinished,
  };
}

const PRICE_STEPS = [1, 2, 2.5, 5, 10];

/** Round prices that hold every bar, top first: three to five gridlines. It does not start at nought, because a price is read against its own past. */
export function priceMarks(low: number, high: number): number[] {
  const span = high - low || Math.abs(high) * 0.02 || 1;
  const size = 10 ** Math.floor(Math.log10(span / 4));
  const step = size * (PRICE_STEPS.find((times) => span / (size * times) <= 4) ?? 10);
  const first = Math.ceil(high / step - 1e-9);
  const last = Math.floor(low / step + 1e-9);
  const count = Math.max(1, first - last);
  return Array.from({ length: count + 1 }, (_, place) => Number(((first - place) * step).toPrecision(10)));
}

/** A gridline's price: only the places its step needs, and thousands as "97.5k" once they are long. */
export function markWords(mark: number, marks: readonly number[]): string {
  const step = marks.length > 1 ? Math.abs(marks[0]! - marks[1]!) : Math.abs(mark);
  const long = Math.max(...marks) >= 10_000;
  const places = (size: number) => { let digits = 0; while (digits < 12 && Math.abs(size * 10 ** digits - Math.round(size * 10 ** digits)) > 1e-6) digits += 1; return digits; };
  return long ? `${(mark / 1000).toFixed(places(step / 1000))}k` : mark.toFixed(places(step));
}
