import { marketSessions, type MarketSession, type MoveSource } from '@/lib/home-words';
import { localDayIso, sessionDayWords } from '@/lib/local-day';
import { isPriced } from '@/lib/portfolio-totals';
import { listingOf, priceAsOf, priceDayOf, priceSources } from '@/lib/price-as-of';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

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
  if (data.unavailable) return [];
  const marked = new Set(symbols);
  return sessionsBehind(data.signals.filter((signal) => marked.has(signal.symbol) && markPrice(signal) > 0));
}

function sessionsBehind(signals: readonly MoveSource[]): MarkSession[] {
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

/** A holding's price with the day it is from. Known by its stamp alone, it is from an open session only while `priceAsOf` gives it a time. */
function heldPrice(holding: PortfolioHolding, now?: Date): MoveSource {
  const { symbol, priceAsOf: stamp } = holding;
  if (holding.priceBarDay) return { symbol, sessionDate: holding.priceBarDay, priceFinal: holding.priceFinal };
  if (holding.priceSessionDate) return { symbol, sessionDate: holding.priceSessionDate };
  const read = priceAsOf(stamp, symbol, now);
  if (!stamp || !read) return { symbol };
  const { sessions, zone } = listingOf(symbol);
  const readOn = localDayIso(new Date(stamp), zone);
  // A stamp from a weekend or a holiday is when Lyra read the price, which is the close before it.
  const day = sessions ? (priceDayOf({ symbol, lastUpdated: stamp }) ?? readOn) : readOn;
  return { symbol, sessionDate: day, priceFinal: read.label.startsWith('close, ') || day !== readOn };
}

/**
 * Where the prices under a total of holdings are from, and which close: every source once, and each exchange's day
 * once, as `markSourceWords` says it. "Share prices", since a goal's page names consumer prices too. Null when none of them has a price.
 */
export function heldPriceWords(holdings: readonly PortfolioHolding[], now?: Date): string | null {
  const priced = holdings.filter(isPriced);
  return markSourceWords(sessionsBehind(priced.map((holding) => heldPrice(holding, now))), now, `Share prices: ${priceSources(priced)}`);
}

/** "Prices: Yahoo Finance, Friday's close", or each exchange once where they differ: "US Thursday's close, ASX session open";
 * "closes from Monday to Thursday" where one exchange's prices are from different days. */
export function markSourceWords(sessions: readonly MarkSession[], now?: Date, from = 'Prices: Yahoo Finance'): string | null {
  const [first] = sessions;
  if (!first) return null;
  const day = (iso: string) => sessionDayWords(iso, now);
  const when = (session: MarkSession) => {
    if (session.undated) return 'the day was not read for every price';
    if (session.oldest) return session.open ? `session open, the oldest from ${day(session.oldest)}'s close` : `closes from ${day(session.oldest)} to ${day(session.day)}`;
    return session.open ? 'session open' : `${day(session.day)}'s close`;
  };
  const one = sessions.every((session) => when(session) === when(first));
  return `${from}, ${one ? when(first) : sessions.map((session) => `${session.market} ${when(session)}`).join(', ')}`;
}
