import { formatRate, pathLines, standingOn } from '@/lib/goal';
import type { GoalMonths } from '@/lib/goal-months-read';
import { colourNote, type ColourNote, type GoalColour } from '@/lib/goal-colour';
import type { SavedGoal } from '@/lib/goal-input';
import { monthlyNow, type MonthlyNow } from '@/lib/goal-monthly';
import type { SavedGoalRead } from '@/lib/goal-saved';
import { heldPriceWords } from '@/lib/mark-price';
import { currencyWord } from '@/lib/money-named';
import { bookTotals, type Book } from '@/lib/portfolio-totals';
import { pathNow, type PathNow } from '@/lib/goal-why';
import type { PortfolioHolding } from '@/types/scanner';

/** What the reader has today for their goal: their priced holdings and saved cash, added up as Home does. */
export interface GoalNow {
  amount: number;
  currency: string;
  /** What the total leaves out, such as a holding with no price. */
  note: string | null;
  /** Where the prices in the amount are from, and which close. Null when no price is in it. */
  prices?: string | null;
  /** Nothing is left out of the total (`Book.whole`). Left out here: go by whether there is a note. */
  whole?: boolean;
  /** Nothing is saved in Lyra: no holdings and no cash. */
  empty: boolean;
  /** There are holdings and none is in the total, so the amount is not what they have. */
  uncounted: boolean;
}

/** Holdings, but none with a price (or a rate into the book's currency): the total is then cash alone, or nothing, and says nothing about the reader. */
export const noneCounted = (holdings: PortfolioHolding[], book: Pick<Book, 'valued'>): boolean => holdings.length > 0 && book.valued.length === 0;
/** With no total on the screen there is nothing for "Not in this total" to point to. */
export const leftOutNote = (note: string | null, uncounted: boolean): string | null => (uncounted && note ? note.replace('Not in this total:', 'Left out:') : note);
const NONE_COUNTED = 'None of your holdings could be added up yet.';
const NO_ROAD = 'The road starts from what you have now, so none is drawn.';

export function goalNow(
  holdings: PortfolioHolding[],
  money: { baseCurrency?: string | null; cashAvailable?: number | null } | null,
  fx: Parameters<typeof bookTotals>[3],
): GoalNow {
  const base = money?.baseCurrency ?? null;
  const cash = base !== null && typeof money?.cashAvailable === 'number' ? money.cashAvailable : 0;
  const book = bookTotals(holdings, base, cash, fx);
  return { amount: Math.max(0, book.value + cash), currency: book.currency, note: book.note, prices: heldPriceWords(book.valued.map(({ holding }) => holding)), whole: book.whole ?? !book.note, empty: holdings.length === 0 && cash <= 0, uncounted: noneCounted(holdings, book) };
}

export type RoadStart = { amount: number; /** Nothing is saved in Lyra, so it is the amount they gave with the goal. */ given: boolean } | { lines: string[]; /** What would let it be drawn. */ fix: 'holdings' | 'goal' };

/** Where the road starts, or why it can't be drawn from here. */
export function roadStart(goal: SavedGoal, now: GoalNow): RoadStart {
  if (now.empty) return { amount: goal.startAmount, given: true };
  if (now.uncounted) return { lines: [NONE_COUNTED, NO_ROAD], fix: 'holdings' };
  if (now.currency === goal.currency) return { amount: now.amount, given: false };
  return { lines: [`Your goal is in ${currencyWord(goal.currency)}.`, `Your holdings are added up in ${currencyWord(now.currency)}, so no road is drawn.`], fix: 'goal' };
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
      /** Ahead or behind as a bar against the path (goal-why-b-v3.html), drawn in place of `standing`. Null or left out where there is no path to stand on. */
      path?: PathNow | null;
      /** What "To 2034" needs: the year of its date, where its road starts, in the goal's own currency, and what that leaves out. Null when there is none to offer. */
      road: { year: string; amountNow: number; currency: string; note: string | null } | null;
      /** Amber or red when their shares have been going backwards, or a note that Lyra cannot tell. Left out when it was not read; null for no colour. Being behind the path is never one. */
      colour?: ColourNote | null;
      /** Their monthly amount today: what to ask, once, and what is next. Left out when their months were not read; null when they add nothing each month. */
      monthly?: MonthlyNow | null;
    };

/** `live` is the reader's own data, not the sample or Solo; `equity` is null when there is no book to compare; `uncounted` is `noneCounted`. */
export function goalCardPlan({ saved, live, baseCurrency, bookCurrency, equity, note, whole = !note, uncounted, today, months, colour }: { /** Nothing is left out of the total (`Book.whole`): a note that only names a rate does not stop the path starting again. */ whole?: boolean; /** Whether their shares have been going backwards (goal-colour-read). Null or left out: not read, so no colour. */ colour?: GoalColour | null; /** Their months as kept (account_deposits). Null or left out: not read, so nothing is asked. */ months?: GoalMonths | null; saved: SavedGoalRead; live: boolean; baseCurrency: string | null; bookCurrency: string; equity: number | null; note: string | null; uncounted: boolean; today: string }): GoalCardPlan | undefined {
  if (!live) return undefined;
  if (saved.state !== 'saved') return saved.state === 'none' ? { state: 'none' } : undefined;
  const { goal } = saved;
  const read = !moneyUnread(saved, baseCurrency);
  const known = read && !uncounted && equity !== null && goal.currency === bookCurrency;
  // Nothing saved in Lyra: the road starts from the amount they gave with the goal, as `roadStart` has it.
  const amountNow = known ? equity : read && !uncounted && equity === null ? goal.startAmount : null;
  return {
    state: 'saved',
    noDate: goal.targetDate === null,
    rate: goal.kind === 'yearly_rate' ? `${formatRate(goal.targetValue)} a year` : null,
    standing: known ? pathLines(standingOn(goal, today, equity)) : read && uncounted ? [NONE_COUNTED, ...(goal.targetDate ? [NO_ROAD] : [])] : [],
    path: known ? pathNow(goal, today, equity) : null,
    road: amountNow !== null && goal.targetDate !== null ? { year: goal.targetDate.slice(0, 4), amountNow, currency: goal.currency, note: known ? note : null } : null,
    ...(colour ? { colour: colourNote(colour) } : {}),
    ...(months ? { monthly: monthlyNow(goal, months.months, today, { differs: months.differs, keeps: months.keeps, amountNow: known && whole ? equity : null }) } : {}),
  };
}
