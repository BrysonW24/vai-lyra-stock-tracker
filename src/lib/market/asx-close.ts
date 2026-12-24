/**
 * Which two ASX closes make one day's move - pure.
 *
 * A one-day move is the latest close against the close of the session just before it. The provider dates
 * each daily bar but says nothing about gaps, so the two sessions are named here from the ASX calendar and a
 * reply is used only when it holds exactly those two. Anything else is refused under a name, never patched.
 */
import { localDayIso } from '@/lib/local-day';
import { ASX_MARKET_CALENDAR_END, isTradingDayOn } from '@/lib/market-calendar';

/** The ASX holiday list starts here: before it a holiday would count as a session. */
const CALENDAR_START = '2026-01-01';

export interface CloseWindow {
  /** The Sydney calendar day of the read. */
  day: string;
  slot: 'day' | 'evening';
  /** The session whose close is expected. */
  session: string;
  /** The ASX session just before it. */
  previous: string;
}

const sydneyHour = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', hourCycle: 'h23' });

function dayBefore(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

function sessionOnOrBefore(day: string): string {
  let session = day;
  while (!isTradingDayOn(session, 'ASX')) session = dayBefore(session);
  return session;
}

/**
 * The two sessions a read at `now` should hold. From 6 pm Sydney the expected close is today's; before that
 * it is the previous trading day's. 6 pm is Lyra's own refresh time: the provider gives no closing instant.
 * Null outside the days the ASX calendar is known for.
 */
export function asxCloseWindow(now: Date): CloseWindow | null {
  if (!Number.isFinite(now.getTime())) return null;
  const day = localDayIso(now, 'Australia/Sydney');
  if (day < CALENDAR_START || day > ASX_MARKET_CALENDAR_END) return null;
  const slot = Number(sydneyHour.format(now)) >= 18 ? 'evening' : 'day';
  const session = sessionOnOrBefore(slot === 'evening' ? day : dayBefore(day));
  const previous = sessionOnOrBefore(dayBefore(session));
  return previous < CALENDAR_START ? null : { day, slot, session, previous };
}

export interface ObservedClose {
  session: string;
  close: number;
  /** When Lyra first read a close for this session. */
  firstSeenAt: string;
  /** Set when the provider later gave a different close: the value first read, and when the change was seen. */
  revision?: { from: number; seenAt: string };
}

export interface AsxCloses {
  symbol: string;
  readAt: string;
  latest: ObservedClose;
  prior: ObservedClose;
}

export type CloseRefusal =
  | 'unavailable' | 'empty' | 'malformed' | 'duplicate' | 'unexpected-session'
  | 'wrong-listing' | 'invalid-close' | 'missing-latest' | 'missing-prior';

export type CloseAssessment = { refused: CloseRefusal } | { closes: AsxCloses };

function validDay(day: unknown): day is string {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

/** Carry a session's first sighting forward; a changed value keeps what was first read. */
function observed(session: string, close: number, readAt: string, last?: AsxCloses): ObservedClose {
  const seen = last && [last.latest, last.prior].find((bar) => bar.session === session);
  if (!seen) return { session, close, firstSeenAt: readAt };
  if (seen.close === close) return seen;
  // The first value read stays on record however many times the provider restates the bar.
  return { session, close, firstSeenAt: seen.firstSeenAt, revision: { from: seen.revision?.from ?? seen.close, seenAt: readAt } };
}

/**
 * Read a raw end-of-day reply against the two sessions asked for. The whole reply is judged before any row is
 * dropped: one bad row inside the window refuses it. `last` is the previous accepted read of this symbol.
 */
export function assessAsxCloses(symbol: string, window: CloseWindow, rows: unknown, readAt: string, last?: AsxCloses | null): CloseAssessment {
  if (rows == null) return { refused: 'unavailable' };
  if (!Array.isArray(rows)) return { refused: 'malformed' };
  if (!rows.length) return { refused: 'empty' };
  const code = symbol.slice(0, -3);
  const closes = new Map<string, number>();
  for (const row of rows as Array<Record<string, unknown> | null>) {
    const date = row?.date;
    if (!row || !validDay(date)) return { refused: 'malformed' };
    if (date < window.previous || date > window.session) continue;
    // A bar dated between the two sessions is a day the calendar says the ASX was shut.
    if (date !== window.previous && date !== window.session) return { refused: 'unexpected-session' };
    if (closes.has(date)) return { refused: 'duplicate' };
    if ((row.code != null && row.code !== code && row.code !== `${code}.AU`) || (row.currency != null && row.currency !== 'AUD')) {
      return { refused: 'wrong-listing' };
    }
    if (typeof row.close !== 'number' || !Number.isFinite(row.close) || row.close <= 0) return { refused: 'invalid-close' };
    closes.set(date, row.close);
  }
  const latest = closes.get(window.session);
  const prior = closes.get(window.previous);
  if (latest === undefined) return { refused: 'missing-latest' };
  if (prior === undefined) return { refused: 'missing-prior' };
  const before = last && last.symbol === symbol && last.readAt <= readAt ? last : undefined;
  return {
    closes: {
      symbol, readAt,
      latest: observed(window.session, latest, readAt, before),
      prior: observed(window.previous, prior, readAt, before),
    },
  };
}
