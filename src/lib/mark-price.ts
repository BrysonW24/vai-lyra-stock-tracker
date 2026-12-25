import { marketSessions, moveSession, type MarketSession, type MoveSource } from '@/lib/home-words';
import { localDayIso, sessionDayWords } from '@/lib/local-day';
import { isPriced } from '@/lib/portfolio-totals';
import { isKnown } from '@/lib/score-words';
import { lastFinishedSession, listingOf, priceAsOf, priceDayOf, priceSources } from '@/lib/price-as-of';
import type { DashboardData, PortfolioHolding, SignalRow } from '@/types/scanner';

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
export type MarkSession = MarketSession & { oldest?: string; undated?: boolean; /** The session is over, and a price in it is from before its close. */ early?: boolean };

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

type DatedPrice = MoveSource & { early?: boolean };

/** The session each dated price is from, one for each exchange: New York and Sydney close on different days. */
export function sessionsBehind(signals: readonly DatedPrice[]): MarkSession[] {
  const oldest = new Map<string, string>();
  const undated = new Set<string>();
  const early = new Set<string>();
  for (const signal of signals) {
    const [one] = marketSessions({ signals: [signal] });
    if (!one) {
      const listing = listingOf(signal.symbol);
      undated.add(listing.sessions ?? listing.place);
      continue;
    }
    if (signal.early) early.add(one.market);
    const known = oldest.get(one.market);
    if (!known || one.day < known) oldest.set(one.market, one.day);
  }
  const dated = marketSessions({ signals }).map((session): MarkSession => {
    const first = oldest.get(session.market);
    const range = { ...session, ...(first && first < session.day ? { oldest: first } : {}), ...(early.has(session.market) ? { early: true } : {}) };
    return undated.has(session.market) ? { ...range, undated: true } : range;
  });
  const seen = new Set(dated.map((session) => session.market));
  return [...dated, ...[...undated].filter((market) => !seen.has(market)).sort().map((market): MarkSession => ({ market, open: false, day: '', undated: true }))];
}

/** The scan stamps an hourly bar with the time it opened, so the bar that ends at the close is stamped up to an hour before. */
const BAR_MS = 3_600_000;

/**
 * A holding's price with the day it is from. Its session is open only until the exchange shuts, by its own hours. Once
 * it has shut, a price that does not reach the close is `early`, never the close. An exchange whose hours Lyra does not
 * hold is never called open.
 */
function heldPrice(holding: PortfolioHolding, now: Date = new Date()): DatedPrice {
  const { symbol, priceAsOf: stamp, priceBarDay: barDay } = holding;
  if (barDay && holding.priceFinal !== false) return { symbol, sessionDate: barDay };
  if (holding.priceSessionDate) return { symbol, sessionDate: holding.priceSessionDate };
  const at = stamp ? Date.parse(stamp) : Number.NaN;
  const { sessions, zone } = listingOf(symbol);
  if (!sessions) return priceAsOf(stamp, symbol, now)?.label.startsWith('close, ') ? { symbol, sessionDate: localDayIso(new Date(at), zone) } : { symbol };
  const day = barDay ?? priceDayOf({ symbol, lastUpdated: stamp });
  if (!day) return { symbol };
  if (lastFinishedSession(symbol, now) < day) return { symbol, sessionDate: day, priceFinal: false };
  const reachesClose = Number.isFinite(at) && lastFinishedSession(symbol, new Date(at + BAR_MS)) >= day;
  return { symbol, sessionDate: day, early: !reachesClose };
}

/**
 * Where the prices under a total of holdings are from, and which close: every source once, and each exchange's day
 * once, as `markSourceWords` says it. "Share prices", since a goal's page names consumer prices too. Null when none of them has a price.
 */
export function heldPriceWords(holdings: readonly PortfolioHolding[], now?: Date, label = 'Share prices'): string | null {
  const priced = holdings.filter(isPriced);
  return markSourceWords(heldSessions(priced, now), now, `${label}: ${priceSources(priced)}`);
}

/** The sessions behind these holdings' prices, one for each exchange. */
export const heldSessions = (holdings: readonly PortfolioHolding[], now?: Date): MarkSession[] => sessionsBehind(holdings.filter(isPriced).map((holding) => heldPrice(holding, now)));

/** The session one holding's own price is from, or null when no day came with it. */
export const heldSession = (holding: PortfolioHolding, now?: Date) => moveSession(heldPrice(holding, now));

type ScoredRow = Pick<SignalRow, 'symbol' | 'score' | 'scoredDay' | 'sample'>;

/** The close each exchange's scores count to. A sample or a name with no score has none to give. */
const scoreSessions = (signals: readonly ScoredRow[]): MarkSession[] =>
  sessionsBehind(signals.filter((signal) => !signal.sample && isKnown(signal.score)).map((signal) => ({ symbol: signal.symbol, priceDay: signal.scoredDay ?? null })));

/** "Scores: Lyra, US Wednesday's close, ASX Thursday's close". Null when there is no score, or one has no day: none is claimed for it. */
export function scoreDayWords(signals: readonly ScoredRow[], now?: Date): string | null {
  const sessions = scoreSessions(signals);
  return sessions.some((session) => session.undated) ? null : markSourceWords(sessions, now, 'Scores: Lyra');
}

/** "US Wednesday, ASX Thursday", short enough for Home's foot. Null when the scores of one exchange are not all from one close. */
export function scoreDaysShort(signals: readonly ScoredRow[], now?: Date): string | null {
  const sessions = scoreSessions(signals);
  if (sessions.length === 0 || sessions.some((session) => session.undated || session.oldest)) return null;
  return sessions.map((session) => `${session.market} ${sessionDayWords(session.day, now)}`).join(', ');
}

/** "Prices: Yahoo Finance, Friday's close", or each exchange once where they differ: "US Thursday's close, ASX session open";
 * "closes from Monday to Thursday" where one exchange's prices are from different days. */
export function markSourceWords(sessions: readonly MarkSession[], now?: Date, from = 'Prices: Yahoo Finance'): string | null {
  const [first] = sessions;
  if (!first) return null;
  const day = (iso: string) => sessionDayWords(iso, now);
  const when = (session: MarkSession) => {
    if (session.undated) return 'the day was not read for every price';
    if (session.early && session.open) return session.oldest ? `session open, the oldest from ${day(session.oldest)}` : 'session open';
    if (session.early) return session.oldest ? `from ${day(session.oldest)} to ${day(session.day)}, some from before the close` : `some from before ${day(session.day)}'s close`;
    if (session.oldest) return session.open ? `session open, the oldest from ${day(session.oldest)}'s close` : `closes from ${day(session.oldest)} to ${day(session.day)}`;
    return session.open ? 'session open' : `${day(session.day)}'s close`;
  };
  const one = sessions.every((session) => when(session) === when(first));
  return `${from}, ${one ? when(first) : sessions.map((session) => `${session.market} ${when(session)}`).join(', ')}`;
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
