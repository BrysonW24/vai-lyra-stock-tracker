import { listingOf, priceDayOf, scanPriceReach } from '@/lib/price-as-of';
import { localDayIso, sessionDayWords } from '@/lib/local-day';
import { knownGroupName } from '@/lib/group-names';
import type { DashboardData } from '@/types/scanner';

/** One exchange's rows on Home: still trading, or the day of their last close. */
export interface MarketSession {
  /** "US", "ASX", or the exchange's city where Lyra keeps no calendar for it. */
  market: string;
  open: boolean;
  /** The session's day on that exchange's own clock, as the cards date a row. */
  day: string;
  /** The session is over, and a price in it is from before its close. */
  early?: boolean;
}

/**
 * What a stored scan row's price is, when the live read did not answer for it. The scan runs through the session and its
 * row does not say whether the day had ended, so its own stamp does. Null for any other row: a live one says so itself.
 */
function storedReach(signal: MoveSource, now: Date): 'open' | 'early' | 'close' | null {
  if (signal.priceFinal !== undefined || signal.sessionDate || signal.priceDay || signal.asOf || !listingOf(signal.symbol).sessions) return null;
  const day = priceDayOf({ symbol: signal.symbol, lastUpdated: signal.lastUpdated });
  return day ? scanPriceReach(signal.symbol, signal.lastUpdated, day, now) : null;
}

/**
 * The session each exchange's scanned rows are from, read from the rows themselves. Only a stored row needs the clock,
 * to tell a session still open. A row is dated on its own exchange (`moveSession`): New York and Sydney close on
 * different days for most of Sydney's day. An exchange is open while any of its rows still moves; otherwise its day is
 * its newest row's.
 */
export function marketSessions(data: { signals: readonly MoveSource[]; unavailable?: boolean }, now: Date = new Date()): MarketSession[] {
  if (data.unavailable) return [];
  const byMarket = new Map<string, MarketSession>();
  for (const signal of data.signals) {
    if (signal.sample) continue;
    const session = moveSession(signal);
    if (!session) continue;
    const listing = listingOf(signal.symbol);
    const market = listing.sessions ?? listing.place;
    const known = byMarket.get(market);
    const reach = storedReach(signal, now);
    const open = Boolean(known?.open) || session.open || reach === 'open';
    // Only the newest day is named, so only a price from that day can be from before its close.
    const early = (reach === 'early' && !(known && known.day > session.day)) || Boolean(known?.early && known.day >= session.day);
    byMarket.set(market, { market, open, day: known && known.day > session.day ? known.day : session.day, ...(early ? { early: true } : {}) });
  }
  // The earlier close first, as the day went: New York's, then Sydney's.
  return [...byMarket.values()].sort((a, b) => a.day.localeCompare(b.day) || a.market.localeCompare(b.market));
}

/**
 * Which close Home's scanned rows are from, in one short line: "Friday's close" or "Session open" when every exchange
 * agrees, else each exchange once: "Closes: US Thursday, ASX Friday", "US session open, ASX Friday's close". A price
 * from before the close is never called it: "Some from before Friday's close". Null when no real row carries a day.
 */
export function sessionWords(sessions: readonly MarketSession[], now?: Date): string | null {
  const [first] = sessions;
  if (!first) return null;
  const words = (session: MarketSession) => sessionDayWords(session.day, now);
  if (sessions.every((session) => session.open)) return 'Session open';
  if (sessions.some((session) => session.early && !session.open)) {
    const alike = sessions.every((session) => session.early && !session.open && session.day === first.day);
    if (alike) return `Some from before ${words(first)}'s close`;
    return sessions.map((session) => `${session.market} ${session.open ? 'session open' : `${session.early ? 'some from before ' : ''}${words(session)}'s close`}`).join(', ');
  }
  if (sessions.every((session) => !session.open && session.day === first.day)) return `${words(first)}'s close`;
  if (sessions.every((session) => !session.open)) return `Closes: ${sessions.map((session) => `${session.market} ${words(session)}`).join(', ')}`;
  const open = sessions.filter((session) => session.open).map((session) => `${session.market} session open`);
  return [...open, ...sessions.filter((session) => !session.open).map((session) => `${session.market} ${words(session)}'s close`)].join(', ');
}

/**
 * Which session Home's moves come from, in words: 'today' while one is still open, else the newest close: 'Friday', or
 * 'Fri 11 Dec' once it is a week old. Null when no real row carries a date.
 */
export function latestSession(data: Pick<DashboardData, 'signals' | 'unavailable'>, now?: Date): { open: boolean; day: string } | null {
  const sessions = marketSessions(data);
  if (sessions.length === 0) return null;
  if (sessions.some((session) => session.open)) return { open: true, day: 'today' };
  return { open: false, day: sessionDayWords(sessions.at(-1)!.day, now) };
}

export type MoveSource = {
  symbol: string;
  sample?: boolean;
  priceDay?: string | null;
  priceFinal?: boolean;
  lastUpdated?: string | null;
  sessionDate?: string | null;
  asOf?: string | null;
};

/** Date the move on its own exchange. A provider's session date takes priority over the fetch time. */
export function moveSession(source: MoveSource) {
  const supplied = source.sessionDate ?? source.priceDay;
  const stamp = source.asOf ?? source.lastUpdated;
  const day = supplied ?? (stamp && Number.isFinite(Date.parse(stamp)) ? localDayIso(new Date(stamp), listingOf(source.symbol).zone) : null);
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const noon = new Date(day + 'T12:00:00Z');
  if (!Number.isFinite(noon.getTime()) || noon.toISOString().slice(0, 10) !== day) return null;
  return { day, open: source.priceFinal === false };
}

/**
 * The one session every figure here is from, or null when they are from different days or one has no day. A card
 * may name a day over its rows only when this has one: New York and Sydney can close on different days.
 */
export function sharedSession(sources: readonly MoveSource[], now?: Date): { open: boolean; day: string } | null {
  const sessions = sources.filter((source) => !source.sample).map(moveSession);
  const first = sessions[0];
  if (!first || !sessions.every((session) => session?.day === first.day && session.open === first.open)) return null;
  return { open: first.open, day: first.open ? 'today' : sessionDayWords(first.day, now) };
}

/** A book headline may name a day only when every included price agrees, including the year and week. */
export function moveDayWords(sources: readonly MoveSource[], now?: Date): string {
  const session = sharedSession(sources, now);
  if (!session) return 'last session';
  return session.open ? 'today' : `on ${session.day}`;
}

/** What a row prints in place of one name's move when the day that move is from is not known. */
export const DAY_NOT_KNOWN = 'Day not known';

/**
 * The day ONE name's move is from: "today", "on Friday", or null when no day came with it. A headline over several
 * names keeps `moveDayWords`, whose "last session" means they are not all from one day, which is another fact.
 */
export function dayOfMove(source: MoveSource, now?: Date): string | null {
  const session = sharedSession([{ ...source, sample: false }], now);
  return session ? (session.open ? 'today' : `on ${session.day}`) : null;
}

/**
 * One name's move as a row prints it: the figure with its day. A figure nobody can place on a day is not printed:
 * the row says "Day not known" beside the price. `known` is false then, so the caller leaves the line uncoloured.
 */
export function moveWithDay(figure: string, when: string | null): { text: string; known: boolean } {
  return when === null ? { text: DAY_NOT_KNOWN, known: false } : { text: `${figure} ${when}`, known: true };
}

/** The name's group as the worker files it, or undefined when it is not one of the worker's groups. */
export function industryOf(data: Pick<DashboardData, 'tickers'>, symbol: string): string | undefined {
  // The worker's own group, from the one table Updates, Watchlist and Portfolio read (Lyra-comms, 15 Dec).
  return knownGroupName(data.tickers.find((ticker) => ticker.symbol === symbol)?.category) ?? undefined;
}

/** "Texas Instruments · Semiconductors"; the company alone when no group is known. */
export function companyLine(data: Pick<DashboardData, 'tickers'>, symbol: string, company: string): string {
  const industry = industryOf(data, symbol);
  const name = company === symbol ? '' : company;
  return [name, industry].filter(Boolean).join(' · ');
}
