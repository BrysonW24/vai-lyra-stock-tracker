import { listingOf } from '@/lib/price-as-of';
import { localDayIso, sessionDayWords } from '@/lib/local-day';
import { knownGroupName } from '@/lib/group-names';
import { newYorkDay } from '@/lib/live-signals';
import type { DashboardData } from '@/types/scanner';

/**
 * Which session Home's moves come from, in words: 'today' while it is still open, else 'Friday', or 'Fri 11 Dec' once it is a week old.
 * The day is read from the scored rows themselves, never from the clock, which only says how old it is; null when no
 * real row carries a date.
 */
export function latestSession(data: Pick<DashboardData, 'signals' | 'unavailable'>, now?: Date): { open: boolean; day: string } | null {
  if (data.unavailable) return null;
  const real = data.signals.filter((signal) => !signal.sample);
  if (real.some((signal) => signal.priceFinal === false)) return { open: true, day: 'today' };
  const days = real.flatMap((signal) => {
    if (signal.priceDay) return [signal.priceDay.slice(0, 10)];
    const stamp = Date.parse(signal.lastUpdated);
    return Number.isFinite(stamp) ? [newYorkDay(stamp / 1000)] : [];
  });
  const last = days.sort().at(-1);
  if (!last) return null;
  return { open: false, day: sessionDayWords(last, now) };
}

type MoveSource = {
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
