import { marketSessions, type MarketSession } from '@/lib/home-words';
import { sessionDayWords } from '@/lib/local-day';
import type { DashboardData } from '@/types/scanner';

/**
 * The close a mark may use. A signal the live read failed to refresh carries an authored sample
 * close (sample: true); that is not a price, so it returns 0 and callers fall back to what they
 * already do for a name with no price (entry price, no figure, or the name left out).
 */
export function markPrice(signal: { close?: number | null; sample?: boolean } | undefined): number {
  if (!signal || signal.sample) return 0;
  const close = Number(signal.close);
  return Number.isFinite(close) && close > 0 ? close : 0;
}

/**
 * The session each marked name's scan price is from, one for each exchange, so a screen that values shares at the mark
 * can say which close that was. Empty when no name is marked or the scan carries no day.
 */
export function markSessions(data: Pick<DashboardData, 'signals' | 'unavailable'>, symbols: readonly string[]): MarketSession[] {
  const marked = new Set(symbols);
  return marketSessions({ signals: data.signals.filter((signal) => marked.has(signal.symbol) && markPrice(signal) > 0), unavailable: data.unavailable });
}

/** "Prices: Yahoo Finance, Friday's close", or each exchange once where they differ: "US Thursday's close, ASX session open". */
export function markSourceWords(sessions: readonly MarketSession[], now?: Date): string | null {
  const [first] = sessions;
  if (!first) return null;
  const when = (session: MarketSession) => (session.open ? 'session open' : `${sessionDayWords(session.day, now)}'s close`);
  const one = sessions.every((session) => when(session) === when(first));
  return `Prices: Yahoo Finance, ${one ? when(first) : sessions.map((session) => `${session.market} ${when(session)}`).join(', ')}`;
}
