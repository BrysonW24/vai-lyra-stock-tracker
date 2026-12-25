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

/** An exchange's session, with the day of the oldest marked price when its marked prices are not all from one day. */
export type MarkSession = MarketSession & { oldest?: string };

/**
 * The session each marked name's scan price is from, one for each exchange, so a screen that values shares at the mark
 * can say which close that was. Empty when no name is marked or the scan carries no day. The scan keeps a row that
 * is days older than its newest, so `oldest` is there when two marked names on one exchange are from different days.
 */
export function markSessions(data: Pick<DashboardData, 'signals' | 'unavailable'>, symbols: readonly string[]): MarkSession[] {
  const marked = new Set(symbols);
  const signals = data.signals.filter((signal) => marked.has(signal.symbol) && markPrice(signal) > 0);
  const oldest = new Map<string, string>();
  for (const signal of signals) {
    for (const one of marketSessions({ signals: [signal], unavailable: data.unavailable })) {
      const known = oldest.get(one.market);
      if (!known || one.day < known) oldest.set(one.market, one.day);
    }
  }
  return marketSessions({ signals, unavailable: data.unavailable }).map((session) => {
    const first = oldest.get(session.market);
    return first && first < session.day ? { ...session, oldest: first } : session;
  });
}

/** "Prices: Yahoo Finance, Friday's close", or each exchange once where they differ: "US Thursday's close, ASX session open";
 * "closes from Monday to Thursday" where one exchange's prices are from different days. */
export function markSourceWords(sessions: readonly MarkSession[], now?: Date): string | null {
  const [first] = sessions;
  if (!first) return null;
  const day = (iso: string) => sessionDayWords(iso, now);
  const when = (session: MarkSession) => {
    if (session.oldest) return session.open ? `session open, the oldest from ${day(session.oldest)}'s close` : `closes from ${day(session.oldest)} to ${day(session.day)}`;
    return session.open ? 'session open' : `${day(session.day)}'s close`;
  };
  const one = sessions.every((session) => when(session) === when(first));
  return `Prices: Yahoo Finance, ${one ? when(first) : sessions.map((session) => `${session.market} ${when(session)}`).join(', ')}`;
}
