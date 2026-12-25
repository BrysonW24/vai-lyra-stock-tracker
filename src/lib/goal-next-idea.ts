import type { DashboardData, SignalRow } from '@/types/scanner';
import type { CalendarEvent } from '@/lib/calendar';
import { formatNumber } from '@/lib/format';
import type { SignalHistory } from '@/lib/outcomes';
import { dayWords } from '@/lib/track-record';
import { whyNotTry } from '@/lib/trading/can-try';
import { onesToWatch, type WatchReason } from '@/lib/watch-reasons';

/**
 * The one idea the goal card on Home ends with (review fix list row 17, approved by the founder on 25 Dec 2026): a
 * name with its evidence and one button to try it with pretend money. Every line is a stored fact, and a line with
 * no fact behind it is left out. Nothing here says the idea suits the goal or will reach it.
 */
export interface GoalIdea {
  signal: SignalRow;
  /** Why it is on the list: its contract or insider purchase first, then the reasons from its prices. */
  reasons: WatchReason[];
  /** "41 of 58 strong setups rose above costs in 20 trading days": every past strong setup, not this name's own reason. Null when none has a result yet, or the count was not read. */
  count: string | null;
  /** What the count was made on and the day of its newest setup. Absent when there is no count. */
  countFrom?: string;
  /** "Results 27 Jan 2027", the next results day the calendar holds. Null when it holds none. */
  results: string | null;
}

/**
 * Whether a pretend trade started from the goal card can be kept as started there. The table's list of places gained
 * 'goal_card' in migration 151, applied on live on 26 Dec 2026, so this is true and the card's button opens the
 * pretend trade in two taps. Were it false, the card would open the stock page instead: it never sends a place the
 * table would refuse, and never an untrue one.
 */
export const GOAL_CARD_TRADES_KEPT = true;

/**
 * "41 of 58 strong setups rose above costs in 20 trading days". It names what was counted, because it sits under one
 * name's own reasons and is not a count of those; "rose" is above the cost of trading (outcomes.ts). Only a real
 * count is put into words: anything else is no line at all.
 */
export function ideaCount(history: SignalHistory | undefined): string | null {
  if (!history || history.state !== 'counted' || history.measured < 1) return null;
  return `${formatNumber(history.rose, 0)} of ${formatNumber(history.measured, 0)} strong ${history.measured === 1 ? 'setup' : 'setups'} rose above costs in 20 trading days`;
}

/** "Counted on Yahoo Finance prices, newest setup 1 Dec 2026". The day is said to be unknown rather than left out. */
export function ideaCountFrom(history: SignalHistory | undefined): string | undefined {
  if (!history || history.state !== 'counted' || history.measured < 1) return undefined;
  return `Counted on Yahoo Finance prices, ${history.newest ? `newest setup ${dayWords(history.newest)}` : 'newest day not known'}`;
}

/** The name's next results day on or after `today` (YYYY-MM-DD), from a calendar that was really read. */
export function ideaResults(events: readonly CalendarEvent[] | null, symbol: string, today: string): string | null {
  const next = (events ?? []).filter((event) => event.type === 'earnings' && event.ticker === symbol && event.date.slice(0, 10) >= today).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))[0];
  return next ? `Results ${dayWords(next.date.slice(0, 10))}` : null;
}

/**
 * The first of Home's own "Ones to watch" that can be tried: a strong setup the reader neither holds nor watches,
 * and is not already trying or muting, with a reason to show. Null for a reader with no account's book (the sample, Solo), when the day's rows could not
 * be read, and on a day with no such name: the card then ends as it did before.
 */
export function goalIdea({ data, sourced, history, events, today, now, trying = [], muted = () => false }: {
  data: Pick<DashboardData, 'mode' | 'unavailable' | 'signals' | 'watchlist' | 'portfolio'>;
  sourced: Record<string, readonly WatchReason[]>;
  history: SignalHistory | undefined;
  events: readonly CalendarEvent[] | null;
  today: string;
  /** The time now: a price older than the last finished session can't be tried, so that name is passed over. */
  now: Date;
  /** Names with an open pretend trade: they are being tried already, so the card offers the next one. */
  trying?: readonly string[];
  /** Whether the reader muted a name or its topic. */
  muted?: (symbol: string) => boolean;
}): GoalIdea | null {
  if (data.mode !== 'supabase' || data.unavailable) return null;
  const mine = [...[...data.watchlist, ...data.portfolio].map((row) => row.symbol), ...trying];
  const one = onesToWatch(data.signals, mine).ones.find(({ signal }) => !muted(signal.symbol) && whyNotTry(signal, signal.symbol, now) === null);
  if (!one) return null;
  return {
    signal: one.signal,
    reasons: [...(sourced[one.signal.symbol] ?? []), ...one.reasons],
    count: ideaCount(history),
    countFrom: ideaCountFrom(history),
    results: ideaResults(events, one.signal.symbol, today),
  };
}
