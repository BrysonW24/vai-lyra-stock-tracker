import { knownGroupName } from '@/lib/group-names';
import { newYorkDay } from '@/lib/live-signals';
import type { DashboardData } from '@/types/scanner';

/**
 * Which session Home's moves come from, in words: 'today' while it is still open, else 'on Friday'.
 * Read from the scored rows themselves, never from the clock; null when no real row carries a date.
 */
export function latestSession(data: Pick<DashboardData, 'signals' | 'unavailable'>): { open: boolean; day: string } | null {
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
  return { open: false, day: new Date(`${last}T12:00:00Z`).toLocaleDateString('en-AU', { weekday: 'long', timeZone: 'UTC' }) };
}

/**
 * The word after a day's move: 'today' while its session is open, else the day it is from
 * ('on Friday'), so Friday's move is never called today's on a Monday. Read from the rows the move
 * came from. 'last session' when no row carries a date.
 */
export function moveDayWords(signals: DashboardData['signals']): string {
  const session = latestSession({ signals, unavailable: false });
  return session ? (session.open ? 'today' : `on ${session.day}`) : 'last session';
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
