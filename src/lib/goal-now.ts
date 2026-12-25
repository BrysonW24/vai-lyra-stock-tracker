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
