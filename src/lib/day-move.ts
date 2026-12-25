/**
 * One name's move for one day - pure. The one answer every book figure reads: either a percent together with
 * where its day comes from, or not known (null). Not known is never 0.00%: a missing figure is not a flat day.
 *
 * Read in this order: the scan's own move for a scanned name; else the move on a quote read on this device;
 * else the move the server's quote carried when the holding was read.
 */
import type { PortfolioHolding, SignalRow } from '@/types/scanner';

/** A quote as far as a day's move needs it. */
export interface MoveQuote {
  changePercent?: number | null;
  sessionDate?: string;
  asOf?: string | null;
}

/** Where a move's day is read from: `moveDayWords` in home-words turns it into "today", "on Friday" or no single day. */
export interface MoveDay {
  symbol: string;
  sample?: boolean;
  priceDay?: string | null;
  priceFinal?: boolean;
  lastUpdated?: string | null;
  sessionDate?: string | null;
  asOf?: string | null;
}

/** A watched name with no day's move to show. */
export const NO_DAY_CHANGE = 'no day change yet';

export interface DayMove {
  /** The day's change in percent. */
  pct: number;
  day: MoveDay;
}

const usable = (move: unknown): move is number => typeof move === 'number' && Number.isFinite(move) && move > -100;

export function dayMove(
  symbol: string,
  from: {
    signal?: SignalRow | null;
    quote?: MoveQuote | null;
    holding?: Pick<PortfolioHolding, 'dayChangePct' | 'moveDay' | 'priceSessionDate' | 'priceAsOf'> | null;
  },
): DayMove | null {
  const { signal, quote, holding } = from;
  // NaN is a scanned name whose move was not read: the quote may still have it.
  if (signal && !signal.sample && Number.isFinite(signal.priceChange1d)) {
    return usable(signal.priceChange1d) ? { pct: signal.priceChange1d, day: signal } : null;
  }
  if (usable(quote?.changePercent)) return { pct: quote.changePercent, day: { symbol, sessionDate: quote.sessionDate, asOf: quote.asOf } };
  // The move's own day where the holding keeps one: its price can be a scan's, from another day.
  if (usable(holding?.dayChangePct)) {
    return { pct: holding.dayChangePct, day: { symbol, ...(holding.moveDay ?? { sessionDate: holding.priceSessionDate, asOf: holding.priceAsOf }) } };
  }
  return null;
}
