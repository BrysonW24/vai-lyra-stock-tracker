import { closeOn, exchangeOf, isTradingDayOn, nyParts, US_MARKET_CALENDAR_END, US_MARKET_CALENDAR_START } from '@/lib/market-calendar';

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
  /** The market was shut on the event's date, so there is no close for it to sit on. */
  | 'not-a-session'
  /** The closing time of the session it would sit on is not known here. */
  | 'close-unknown'
  /** The date or time could not be read. */
  | 'unreadable';

export type DotPlace = { placed: true; session: string } | { placed: false; why: NotPlaced };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A time of day and a zone, both written out. Without the zone the instant is not known. */
const TIMED = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

const no = (why: NotPlaced): DotPlace => ({ placed: false, why });
const isDay = (day: string) => DAY.test(day) && Number.isFinite(Date.parse(`${day}T00:00:00Z`));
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
  if (!Number.isFinite(when)) return no('unreadable');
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
  // The chart's first session is right only when the session before it, which the chart does not hold, had
  // already closed. Published before that close, the item belongs to a session older than the chart.
  if (index === 0 && when < closeOn(sessionBefore(session)).getTime()) return no('before-chart');
  return { placed: true, session };
}

function onItsOwnDay(day: string, days: string[], all: readonly string[]): DotPlace {
  if (!isDay(day)) return no('unreadable');
  if (days.includes(day)) return { placed: true, session: day };
  const first = all.find(isDay);
  if (first === undefined) return no('not-yet');
  if (day < first) return no('before-chart');
  const last = days[days.length - 1];
  // After the last finished session: a day still trading, or one that has not come.
  if (last === undefined || day > last) return no('not-yet');
  return no('not-a-session');
}

/**
 * The session an item's dot sits on, or why it has none. `symbol` says which exchange's closing times apply
 * (a name ending .AX trades on the ASX; any other is read as a US listing).
 */
export function whereADotSits(item: DatedItem, sessions: ChartSessions, symbol: string): DotPlace {
  const days = finished(sessions);
  if (item.kind === 'event') return onItsOwnDay(item.day.trim(), days, sessions.dates);
  if ('day' in item) return isDay(item.day.trim()) ? no('no-time') : no('unreadable');
  return publishedAt(item.at, days, symbol);
}
