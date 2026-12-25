import { marketSessions, type MarketSession } from '@/lib/home-words';
import { sessionDayWords } from '@/lib/local-day';
import { listingOf } from '@/lib/price-as-of';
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
 * An exchange's session, with the day of the oldest marked price when its marked prices are not all from one day, and
 * `undated` when one of them carries no day at all (`day` is then '' if none does).
 */
export type MarkSession = MarketSession & { oldest?: string; undated?: boolean };

/**
 * The session each marked name's scan price is from, one for each exchange, so a screen that values shares at the mark
 * can say which close that was. Empty when no name is marked or the scan carries no day. The scan keeps a row that
 * is days older than its newest, so `oldest` is there when two marked names on one exchange are from different days.
 */
export function markSessions(data: Pick<DashboardData, 'signals' | 'unavailable'>, symbols: readonly string[]): MarkSession[] {
  const marked = new Set(symbols);
  const signals = data.signals.filter((signal) => marked.has(signal.symbol) && markPrice(signal) > 0);
  if (data.unavailable) return [];
  const oldest = new Map<string, string>();
  const undated = new Set<string>();
  for (const signal of signals) {
    const [one] = marketSessions({ signals: [signal] });
    if (!one) {
      const listing = listingOf(signal.symbol);
      undated.add(listing.sessions ?? listing.place);
      continue;
    }
    const known = oldest.get(one.market);
    if (!known || one.day < known) oldest.set(one.market, one.day);
  }
  const dated = marketSessions({ signals }).map((session): MarkSession => {
    const first = oldest.get(session.market);
    const range = first && first < session.day ? { ...session, oldest: first } : session;
    return undated.has(session.market) ? { ...range, undated: true } : range;
  });
  const seen = new Set(dated.map((session) => session.market));
  return [...dated, ...[...undated].filter((market) => !seen.has(market)).sort().map((market): MarkSession => ({ market, open: false, day: '', undated: true }))];
}

/** "Prices: Yahoo Finance, Friday's close", or each exchange once where they differ: "US Thursday's close, ASX session open";
 * "closes from Monday to Thursday" where one exchange's prices are from different days. */
export function markSourceWords(sessions: readonly MarkSession[], now?: Date): string | null {
  const [first] = sessions;
  if (!first) return null;
  const day = (iso: string) => sessionDayWords(iso, now);
  const when = (session: MarkSession) => {
    if (session.undated) return 'the day was not read for every price';
    if (session.oldest) return session.open ? `session open, the oldest from ${day(session.oldest)}'s close` : `closes from ${day(session.oldest)} to ${day(session.day)}`;
    return session.open ? 'session open' : `${day(session.day)}'s close`;
  };
  const one = sessions.every((session) => when(session) === when(first));
  return `Prices: Yahoo Finance, ${one ? when(first) : sessions.map((session) => `${session.market} ${when(session)}`).join(', ')}`;
}

/** "Exchange rate for USD: Yahoo Finance, 24 Dec", one line for each rate a total was worked out with. */
export function rateSourceWords(rates: ReadonlyArray<{ from: string; session: string }> | undefined): string[] {
  const dayMonth = (session: string) => new Date(`${session}T00:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return (rates ?? []).map(({ from, session }) => `Exchange rate for ${from}: Yahoo Finance, ${dayMonth(session)}`);
}

/** What a practice order's price is: the sessions it is from, or a sample. */
export interface OrderPriceFrom {
  sessions: MarkSession[];
  sample?: true;
}

/** Where the price an order is worked out from came from: the scan's own row for that name, never a quote looked up beside it. */
export function orderPriceFrom(data: Pick<DashboardData, 'signals' | 'unavailable'>, symbol: string): OrderPriceFrom {
  const sample = data.signals.some((signal) => signal.symbol === symbol && signal.sample);
  return { sessions: markSessions(data, [symbol]), ...(sample ? { sample: true as const } : {}) };
}

/** The line under a practice order. With no day on the price it says so, and never names one. */
export function orderPriceWords(from: OrderPriceFrom, now?: Date): string {
  if (from.sample) return 'Price: sample figures';
  return markSourceWords(from.sessions, now) ?? 'The day of this price was not read';
}
