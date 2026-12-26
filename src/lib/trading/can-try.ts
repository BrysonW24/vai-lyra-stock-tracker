import { tradingCurrency } from '@/lib/fx';
import { dayInWords } from '@/lib/local-day';
import { markPrice } from '@/lib/mark-price';
import { lastFinishedSession, priceDayOf } from '@/lib/price-as-of';
import { isKnown } from '@/lib/score-words';
import type { SignalRow } from '@/types/scanner';

/** Why a company can't be tried with pretend money right now. */
export interface NotTried {
  kind: 'no_scan' | 'no_score' | 'no_price' | 'no_currency' | 'no_day' | 'late';
  /** The whole sentence, as the pretend trade's sheet says it. */
  reason: string;
  /** The same reason after "because", for a screen that says it in the button's place. */
  because: string;
}

/** "26 Oct" for a plain YYYY-MM-DD day. */
const dayAndMonth = (day: string) => dayInWords(day).replace(/^\S+ /, '');

/**
 * The one rule for whether a company can be tried with pretend money, or null when it can. The server refuses an order
 * by it, and Home, Ask, the stock page and Test an idea ask it before they offer the button. A trade plan does not yet.
 * The price must be from the exchange's current session or its last finished one, so a weekend or a holiday never
 * refuses a good close.
 */
export function whyNotTry(signal: SignalRow | undefined, symbol: string, now: Date): NotTried | null {
  if (!signal) return { kind: 'no_scan', reason: `Lyra has no scan for ${symbol} yet, so there is no price to use.`, because: 'Lyra has no scan of it' };
  if (!isKnown(signal.score)) return { kind: 'no_score', reason: `${symbol} has no score yet, so there is nothing to check it on.`, because: 'it has no score' };
  if (!markPrice(signal)) return { kind: 'no_price', reason: `Lyra has no price for ${symbol} right now.`, because: 'Lyra has no price for it right now' };
  if (!tradingCurrency(symbol)) return { kind: 'no_currency', reason: `${symbol} trades in a currency Lyra can't name yet, so it can't go in the practice account.`, because: "it trades in a currency Lyra can't name" };
  const day = priceDayOf(signal);
  if (!day) return { kind: 'no_day', reason: "Lyra can't tell which day its price for this is from, so it can't be tried yet.", because: "Lyra can't tell which day its price is from" };
  if (day < lastFinishedSession(symbol, now)) return { kind: 'late', reason: `The latest price Lyra has for this is from ${dayAndMonth(day)}, so it can't be tried yet.`, because: `Lyra's latest price for it is from ${dayAndMonth(day)}` };
  return null;
}
