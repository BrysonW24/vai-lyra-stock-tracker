/**
 * Currency, for sizing. A reader's cash is in their own currency and a share is priced in its
 * exchange's - dividing one by the other without converting gets the share count wrong.
 */
import { describeHolding } from '@/lib/world/fetch';

/** A rate older than this is not used: a long weekend plus a holiday fits inside it. */
const MAX_RATE_AGE_DAYS = 7;

/**
 * The currency a share is priced in, from its listing: no suffix is US dollars, `.AX` is Australian
 * dollars. Null for any other suffix - Lyra does not size what it cannot name the currency of
 * (London, for one, quotes in pence).
 */
export function tradingCurrency(symbol: string): 'USD' | 'AUD' | null {
  const upper = symbol.trim().toUpperCase();
  if (!upper.includes('.')) return 'USD';
  return upper.endsWith('.AX') ? 'AUD' : null;
}

export interface FxRate {
  /** One unit of `from` in `to`, to four places - the figure shown is the figure used. */
  rate: number;
  from: string;
  to: string;
  /** The trading day of the rate, YYYY-MM-DD. */
  session: string;
}

/** The latest daily close of the pair, or null when it cannot be read or is too old to use. */
export async function fxRate(from: string, to: string, nowMs: number = Date.now(), fetchImpl: typeof fetch = fetch): Promise<FxRate | null> {
  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) return null;
  const move = await describeHolding(`${from}${to}=X`, nowMs, fetchImpl).catch(() => null);
  if (!move || !(move.last > 0)) return null;
  const age = (nowMs - Date.parse(`${move.session}T00:00:00Z`)) / 86_400_000;
  if (!(age <= MAX_RATE_AGE_DAYS)) return null;
  return { rate: Math.round(move.last * 10_000) / 10_000, from, to, session: move.session };
}
