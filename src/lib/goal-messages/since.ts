/**
 * What the prices did around a goal message: since it was sent, in the run before it, and beside the reader's own
 * company it was tied to. Pure, from daily closes only. Every span starts and ends on a close that is there, and one
 * whose ends are missing is null, so the page says it is not known and never draws part of it as the whole.
 */
import type { DailyCloses } from '@/lib/market/daily-closes';

export interface Closes {
  dates: string[];
  closes: number[];
}

export interface Span {
  /** Percent from the first day, one for each close. */
  line: number[];
  pct: number;
  from: string;
  to: string;
}

/** The finished days only: a price from a day still trading is not that day's close. */
export function finishedCloses(read: DailyCloses | null): Closes | null {
  if (!read) return null;
  const end = read.lastDayFinished ? read.dates.length : read.dates.length - 1;
  return { dates: read.dates.slice(0, end), closes: read.closes.slice(0, end) };
}

function span({ dates, closes }: Closes, first: number, last: number): Span | null {
  const start = closes[first];
  if (first < 0 || last <= first || !start) return null;
  const line = closes.slice(first, last + 1).map((close) => (close / start - 1) * 100);
  return { line, pct: line[line.length - 1]!, from: dates[first]!, to: dates[last]! };
}

export type Became =
  | { state: 'known'; since: Span }
  /** No market day has closed since the price the message gave. */
  | { state: 'none_yet' }
  /** The message gave no closing price, so there is nothing to count from. */
  | { state: 'no_price' }
  | { state: 'unknown' };

/** From the close the message gave to the last finished one. */
export function becameOf(read: Closes | null, closeOn: string | null): Became {
  if (!closeOn) return { state: 'no_price' };
  const at = read ? read.dates.indexOf(closeOn) : -1;
  if (!read || at < 0) return { state: 'unknown' };
  const since = span(read, at, read.dates.length - 1);
  return since ? { state: 'known', since } : at === read.dates.length - 1 ? { state: 'none_yet' } : { state: 'unknown' };
}

/** The line of the run the message told, or null when these closes do not tell the same run. */
export function runLine(read: Closes | null, run: { pct: number; days: number; on: string | null } | null): Span | null {
  const at = read && run?.on ? read.dates.indexOf(run.on) : -1;
  if (!read || at < 0 || !run) return null;
  const start = new Date(Date.parse(`${run.on}T12:00:00Z`) - run.days * 86_400_000).toISOString().slice(0, 10);
  // The last close on or before that day, as the message measures it.
  const first = read.dates.reduce((found, date, i) => (date <= start ? i : found), -1);
  const drawn = span(read, first, at);
  // The message rounds to a tenth under ten percent and to a whole number over it.
  return drawn && Math.abs(drawn.pct - run.pct) <= 1 ? drawn : null;
}

/** Six months of trading days. */
export const TOGETHER_DAYS = 126;

export interface Together {
  /** How many of those days both rose, or both fell. */
  same: number;
  of: number;
  mine: Span;
  theirs: Span;
}

/** Two companies over the same 126 trading days up to the message's close. Null when either is missing any of them. */
export function movedTogether(mine: Closes | null, theirs: Closes | null, closeOn: string | null): Together | null {
  if (!mine || !theirs || !closeOn) return null;
  const last = mine.dates.indexOf(closeOn);
  const other = theirs.dates.indexOf(closeOn);
  const first = last - TOGETHER_DAYS;
  const from = other - TOGETHER_DAYS;
  if (first < 0 || from < 0 || mine.dates.slice(first, last + 1).join() !== theirs.dates.slice(from, other + 1).join()) return null;
  const a = span(mine, first, last);
  const b = span(theirs, from, other);
  if (!a || !b) return null;
  let same = 0;
  for (let day = 1; day <= TOGETHER_DAYS; day += 1) {
    if (Math.sign(mine.closes[first + day]! - mine.closes[first + day - 1]!) === Math.sign(theirs.closes[from + day]! - theirs.closes[from + day - 1]!)) same += 1;
  }
  return { same, of: TOGETHER_DAYS, mine: a, theirs: b };
}
