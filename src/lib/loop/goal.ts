/**
 * The reader's real goal as the Test an idea page draws it: ahead of or behind the path, by how much, and a bar of
 * what they have against where the path says they would be. Pure. Behind is worded and drawn exactly as ahead is.
 * Pretend money never counts here.
 */
import { standingOn } from '@/lib/goal';
import type { SavedGoal } from '@/lib/goal-input';
import { roadStart, type GoalNow } from '@/lib/goal-now';
import type { SavedGoalRead } from '@/lib/goal-saved';
import { wholeMoneyNamed } from '@/lib/money-named';
import { priceDayOf, priceSources } from '@/lib/price-as-of';

export type LoopGoal =
  /** Nobody is signed in, or this site keeps no accounts. */
  | { state: 'signed_out' }
  | { state: 'none' }
  /** The goal, or the reader's cash and currency, could not be read. Never "no goal". */
  | { state: 'unread' }
  /** A goal with nothing to stand against: why, one sentence a line. */
  | { state: 'no_standing'; lines: string[] }
  | {
      state: 'standing';
      /** "Ahead of your path", "Behind your path", "On your path", "Goal reached". */
      label: string;
      /** The gap, or what they have when there is no gap to give. */
      figure: string;
      /** The day the plan was set, and how much more they have than they started with. Money they added is in it. */
      since: { day: string; change: string };
      /** What they have and where the path sits, as shares of one track. Null when there is no path figure. */
      bar: { have: number; path: number } | null;
      /** For a screen reader: the two figures behind the picture. */
      says: string;
      /** Where "what you have" comes from, a line each: the prices and their day, the cash, and what the total leaves out or converts. */
      sources: GoalSource[];
    };

/** One line of where the goal card's amount comes from. `from` and `to` are the first and last day its prices are from, as YYYY-MM-DD. */
export interface GoalSource {
  text: string;
  from?: string;
  to?: string;
}

/** What of a holding says where its price is from and the day it is for. */
export interface PricedHolding {
  symbol: string;
  currentPrice?: number | null;
  /** The day of the bar the price is from, or of its session: the price's own day, read before its stamp. */
  priceBarDay?: string | null;
  priceSessionDate?: string | null;
  priceAsOf?: string | null;
  priceSource?: string | null;
}

/**
 * Where the holdings' prices are from and the days they are for, over the holdings that have a price: one with none
 * is in no total, so it adds no source. 'unknown' when no price says its day; null when no holding has a price. The
 * day is the price's own, which may be a session still open: the card says "prices", never "closes".
 */
export type HoldingsPriced = { source: string; from: string; to: string } | 'unknown' | null;
export function holdingsPriced(holdings: readonly PricedHolding[]): HoldingsPriced {
  const priced = holdings.filter((holding) => typeof holding.currentPrice === 'number' && Number.isFinite(holding.currentPrice));
  if (!priced.length) return null;
  const days = priced.flatMap((holding) => priceDayOf({ symbol: holding.symbol, priceDay: holding.priceBarDay ?? holding.priceSessionDate, lastUpdated: holding.priceAsOf }) ?? []).sort();
  return days.length ? { source: priceSources(priced), from: days[0], to: days[days.length - 1] } : 'unknown';
}

/** Nothing of theirs is saved in Lyra, so there is nothing to set against the path. */
const NOTHING_HELD = 'No holdings or cash saved yet, so there is nothing to compare with your path.';

const signed = (value: number, currency: string) => `${value < 0 ? '-' : ''}${wholeMoneyNamed(Math.abs(value), currency)}`;

/** `saved` is the read of the goal, `unread` is `moneyUnread`, `now` the reader's own total, `today` their day. */
export function loopGoal({ saved, live, unread, now, today, priced = null, cash = false }: { saved: SavedGoalRead; live: boolean; unread: boolean; now: GoalNow; today: string; /** `holdingsPriced` of the reader's holdings. */ priced?: HoldingsPriced; /** They have cash saved, so it is in the amount. */ cash?: boolean }): LoopGoal {
  if (saved.state === 'signed_out' || !live) return { state: 'signed_out' };
  if (saved.state === 'none') return { state: 'none' };
  if (saved.state !== 'saved' || unread) return { state: 'unread' };
  const goal: SavedGoal = saved.goal;
  const start = roadStart(goal, now);
  if ('lines' in start) return { state: 'no_standing', lines: start.lines };
  // The amount they typed with the goal never moves, so against a rising path it would only ever fall behind. Your goal leaves it out too.
  if (start.given) return { state: 'no_standing', lines: [NOTHING_HELD] };

  const have = start.amount;
  const standing = standingOn(goal, today, have);
  const money = (value: number) => wholeMoneyNamed(value, goal.currency);
  const gap = standing.difference;
  const label =
    standing.status === 'ahead' ? 'Ahead of your path'
    : standing.status === 'behind' ? 'Behind your path'
    : standing.status === 'on_path' ? 'On your path'
    : standing.status === 'reached' ? 'Goal reached'
    : null;
  if (!label) return { state: 'no_standing', lines: standing.lines };

  const path = standing.expected;
  const top = path !== null ? Math.max(have, path) / 0.8 : 0;
  const hasGap = (standing.status === 'ahead' || standing.status === 'behind') && gap !== null && Math.abs(gap) >= 0.5;
  return {
    state: 'standing',
    label,
    figure: hasGap ? money(Math.abs(gap as number)) : money(have),
    since: { day: goal.startDate, change: signed(have - goal.startAmount, goal.currency) },
    bar: path !== null && top > 0 ? { have: have / top, path: path / top } : null,
    says: path !== null ? `You have ${money(have)}: your path says ${money(path)} by now` : `You have ${money(have)}`,
    sources: [
      ...(priced === 'unknown' ? [{ text: 'Holdings: the day of their prices is not known' }] : priced ? [{ text: `Holdings: ${priced.source} prices`, from: priced.from, to: priced.to }] : []),
      ...(cash ? [{ text: 'Cash: the amount you saved' }] : []),
      ...(now.note ? [{ text: now.note }] : []),
    ],
  };
}
