import { LOCAL_TRADE_ID_PREFIX } from '@/lib/local-trades';

/**
 * What a trade's row can say about its day.
 *
 * `given`: the reader said it. `none`: no day is saved, so the row says so and never shows the day it was logged as
 * the day it was made. `logged`: an account's saved day is the same day the trade was logged. The database and the
 * form both fill that day in when none was typed, so it cannot be told from a day the reader typed, and the row
 * says "logged", which is true of both. A trade kept on this device holds a day only when one was typed.
 */
export type SavedDay = { kind: 'given' | 'logged'; day: string } | { kind: 'none' };

interface DatedTrade {
  id: string;
  created_at: string;
  traded_on?: string | null;
}

/** The day it was logged where the reader is (YYYY-MM-DD). */
export const loggedDay = (trade: DatedTrade): string => new Date(trade.created_at).toLocaleDateString('en-CA');

export function savedDay(trade: DatedTrade): SavedDay {
  const day = trade.traded_on;
  if (!day) return { kind: 'none' };
  if (trade.id.startsWith(LOCAL_TRADE_ID_PREFIX)) return { kind: 'given', day };
  // The database's own today is UTC's; the form's is the reader's.
  const filledIn = day === loggedDay(trade) || day === new Date(trade.created_at).toISOString().slice(0, 10);
  return { kind: filledIn ? 'logged' : 'given', day };
}

/** "Tue 8 Dec", "logged Tue 8 Dec" or "day not given", with the caller's own way of writing a day. */
export function savedDayWords(trade: DatedTrade, write: (day: string) => string): string {
  const saved = savedDay(trade);
  if (saved.kind === 'none') return 'day not given';
  return saved.kind === 'logged' ? `logged ${write(saved.day)}` : write(saved.day);
}
