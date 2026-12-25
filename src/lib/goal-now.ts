import { formatRate, pathLines, standingOn } from '@/lib/goal';
import type { SavedGoalRead } from '@/lib/goal-saved';
import { bookTotals } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

/** What the reader has today for their goal: their priced holdings and saved cash, added up as Home does. */
export interface GoalNow {
  amount: number;
  currency: string;
  /** What the total leaves out, such as a holding with no price. */
  note: string | null;
  /** Nothing is saved in Lyra: no holdings and no cash. */
  empty: boolean;
}

export function goalNow(
  holdings: PortfolioHolding[],
  money: { baseCurrency?: string | null; cashAvailable?: number | null } | null,
  fx: Parameters<typeof bookTotals>[3],
): GoalNow {
  const base = money?.baseCurrency ?? null;
  const cash = base !== null && typeof money?.cashAvailable === 'number' ? money.cashAvailable : 0;
  const book = bookTotals(holdings, base, cash, fx);
  return { amount: Math.max(0, book.value + cash), currency: book.currency, note: book.note, empty: holdings.length === 0 && cash <= 0 };
}

/**
 * A goal can't be saved without a currency (the route refuses it), so one beside no currency means the reader's own
 * settings, their cash among them, were not read. Their cash is then unknown, never nothing.
 */
export const moneyUnread = (saved: SavedGoalRead, baseCurrency: string | null): boolean => saved.state === 'saved' && baseCurrency === null;

/** The signed-in reader's goal as a plan (account_goals), for Home's card. Left out when it could not be read: the card is then as it was. */
export type GoalCardPlan =
  | { state: 'none' }
  | {
      state: 'saved';
      /** It has no date yet, so there is no path to be ahead of or behind. */
      noDate?: boolean;
      /** The goal in a few words when it is a rate, not a figure: "8% a year". */
      rate: string | null;
      /** Ahead or behind the plan's own path, one sentence a line. Empty when what they have now is not known, or is in another currency. */
      standing: string[];
    };

/** `live` is the reader's own data, not the sample or Solo; `equity` is null when there is no book to compare. */
export function goalCardPlan({ saved, live, baseCurrency, bookCurrency, equity, today }: { saved: SavedGoalRead; live: boolean; baseCurrency: string | null; bookCurrency: string; equity: number | null; today: string }): GoalCardPlan | undefined {
  if (!live || (saved.state !== 'none' && saved.state !== 'saved')) return undefined;
  if (saved.state === 'none') return { state: 'none' };
  const { goal } = saved;
  const known = equity !== null && !moneyUnread(saved, baseCurrency) && goal.currency === bookCurrency;
  return {
    state: 'saved',
    noDate: goal.targetDate === null,
    rate: goal.kind === 'yearly_rate' ? `${formatRate(goal.targetValue)} a year` : null,
    standing: known ? pathLines(standingOn(goal, today, equity)) : [],
  };
}
