import { ASX_MARKET_CALENDAR_END, closeOn, exchangeOf, isTradingDayOn, nyParts, US_MARKET_CALENDAR_END, US_MARKET_CALENDAR_START, type Exchange } from '@/lib/market-calendar';

/**
 * Where a dated item sits on a stock's price line (mockups/ticker-v3.html, "Where a dot sits"; the rule as
 * Lyra-comms ruled it on 24 Dec 2026):
 *
 * - A published item (results, a filing, a story) sits on the first trading session whose close came after it
 *   was published. Published at 10:30am New York: that day. Published after the close, or on a weekend: the
 *   next session.
 * - An item with a date and no time is not placed by guess. It keeps its row and has no dot.
 * - An event with its own date (an insider trade, a contract award) sits on that date.
 * - Nothing here says the price moved because of the item: the answer is a session's day and nothing else.
 *
 * A chart can miss a day the market traded: the source drops a day whose close is blank. The rule is about the
 * sessions the market held, not the days the chart holds, so an item that belongs to a missing day is not moved
 * to the next day the chart has. It is not placed, and the reason says the close is missing.
 *
 * Where the answer is not known the item is not placed, and the reason is given so a row can still be drawn.
 * Pure: it reads no clock. Which sessions have finished comes from the closes it is handed.
 */

/** A dated item, said by what is known of its time. */
export type DatedItem =
  /** Published at a known instant: a time with its zone, as in "2026-12-10T21:05:00Z". */
  | { kind: 'published'; at: string }
  /** Published on a day, with no time kept. A source that stores such a day as midnight passes it here. */
  | { kind: 'published'; day: string }
  /** An event that has its own date (YYYY-MM-DD), such as the day an insider traded or an award was signed. */
  | { kind: 'event'; day: string };

/** The sessions on the chart, oldest first, as the daily closes read gives them. */
export interface ChartSessions {
  dates: readonly string[];
  /** False when the source said the last day is still trading, so it has no close yet. */
  lastDayFinished?: boolean;
}

export type NotPlaced =
  /** A date and no time, or a time with no zone: placing it would be a guess. */
  | 'no-time'
  /** No session on the chart has closed after it yet. */
  | 'not-yet'
  /** It is older than the chart's first session. */
  | 'before-chart'
  /** The market was shut on the event's date (a weekend, or a holiday the calendar lists), so there is no close for it to sit on. */
  | 'not-a-session'
  /** The market traded on the day it belongs to, and the chart holds no close for that day. */
  | 'no-close'
  /**
   * What is needed to place it is not known here: the closing time of its session, or, outside the years the
   * calendar lists, whether a weekday the chart skips was a session or a holiday.
   */
  | 'close-unknown'
  /** The date or time could not be read. */
  | 'unreadable';

export type DotPlace = { placed: true; session: string } | { placed: false; why: NotPlaced };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A time of day and a zone, both written out. Without the zone the instant is not known. */
const TIMED = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

const no = (why: NotPlaced): DotPlace => ({ placed: false, why });
/** A day the calendar has. Date.parse rolls 30 February over to 2 March, so the day is read back and compared. */
const isDay = (day: string) => {
  if (!DAY.test(day)) return false;
  const ms = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day;
};
const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** New York's clock at an instant, as minutes after midnight on its own day. */
const newYork = (ms: number) => nyParts(new Date(ms));

/**
 * The last day New York traded before `day`. Outside the calendar's years only weekends are skipped, so a
 * holiday there reads as a trading day: the answer is then later than the truth, never earlier.
 */
function sessionBefore(day: string): string {
  let before = dayBefore(day);
  while (!isTradingDayOn(before, 'US')) before = dayBefore(before);
  return before;
}

/** The years each exchange's holidays are listed for. The ASX list starts with 2026 and keeps no start of its own. */
const LISTED: Record<Exchange, readonly [string, string]> = {
  US: [US_MARKET_CALENDAR_START, US_MARKET_CALENDAR_END],
  ASX: ['2026-01-01', ASX_MARKET_CALENDAR_END],
};
/** The calendar can say whether this day was a session. Outside its years a weekday holiday reads as a trading day. */
const listed = (day: string, exchange: Exchange) => day >= LISTED[exchange][0] && day <= LISTED[exchange][1];
const isWeekend = (day: string) => [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());

/** The sessions that have a close: every day handed over, but for a last day that is still trading. */
function finished(sessions: ChartSessions): string[] {
  const days = sessions.dates.filter(isDay);
  return sessions.lastDayFinished === false ? days.slice(0, -1) : days;
}

function publishedAt(at: string, days: string[], symbol: string): DotPlace {
  const stamp = at.trim();
  if (DAY.test(stamp)) return no('no-time');
  if (!TIMED.test(stamp)) return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(stamp) ? no('no-time') : no('unreadable');
  const when = Date.parse(stamp);
  // The day as written must be one the calendar has: 30 February is not read as 2 March.
  if (!Number.isFinite(when) || !isDay(stamp.slice(0, 10))) return no('unreadable');
  // Lyra holds New York's closing times and its short days. It holds none for the ASX, whose last sessions
  // before Christmas and the new year close early, so a published item there is not placed.
  if (exchangeOf(symbol) !== 'US') return no('close-unknown');
  if (days.length === 0) return no('not-yet');

  const index = days.findIndex((day) => closeOn(day).getTime() > when);
  if (index === -1) return no('not-yet');
  const session = days[index]!;
  // Outside the calendar's years its short days are not listed, so a 1pm close reads as 4pm. An item published
  // on such a day from 1pm New York cannot be told from one published after the close.
  if (session < US_MARKET_CALENDAR_START || session > US_MARKET_CALENDAR_END) {
    const clock = newYork(when);
    if (clock.date === session && clock.minutes >= 13 * 60) return no('close-unknown');
  }
  // The day found is right only when the trading day before it had already closed. Published before that close,
  // the item belongs to an earlier session, one the chart does not hold: older than the chart when the day found
  // is its first, missing from the middle otherwise. (When the day before is on the chart it had closed, or the
  // search above would have stopped there.) Outside the calendar's years that day may have been a holiday, which
  // would make the day found right, so the answer there is that it is not known.
  const before = sessionBefore(session);
  if (when < closeOn(before).getTime()) {
    if (!listed(before, 'US')) return no('close-unknown');
    return index === 0 ? no('before-chart') : no('no-close');
  }
  return { placed: true, session };
}

function onItsOwnDay(day: string, days: string[], all: readonly string[], symbol: string): DotPlace {
  if (!isDay(day)) return no('unreadable');
  if (days.includes(day)) return { placed: true, session: day };
  const first = all.find(isDay);
  if (first === undefined) return no('not-yet');
  if (day < first) return no('before-chart');
  const last = days[days.length - 1];
  // After the last finished session: a day still trading, or one that has not come.
  if (last === undefined || day > last) return no('not-yet');
  // Inside the chart and not on it: the market was shut, or it traded and the chart has no close for the day.
  if (isWeekend(day)) return no('not-a-session');
  const exchange = exchangeOf(symbol);
  if (!listed(day, exchange)) return no('close-unknown');
  return isTradingDayOn(day, exchange) ? no('no-close') : no('not-a-session');
}

/**
 * The session an item's dot sits on, or why it has none. `symbol` says which exchange's closing times apply
 * (a name ending .AX trades on the ASX; any other is read as a US listing).
 */
export function whereADotSits(item: DatedItem, sessions: ChartSessions, symbol: string): DotPlace {
  const days = finished(sessions);
  if (item.kind === 'event') return onItsOwnDay(item.day.trim(), days, sessions.dates, symbol);
  if ('day' in item) return isDay(item.day.trim()) ? no('no-time') : no('unreadable');
  return publishedAt(item.at, days, symbol);
}
