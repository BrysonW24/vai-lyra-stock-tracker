import { NO_COST } from '@/lib/portfolio-totals';
import { currencyLabel } from '@/lib/money-named';

/**
 * The cost basis tile: one figure per currency, joined with " + ". A currency whose holdings have
 * no cost saved says so, never "A$0.00" (a missing value shown as zero).
 */
export function costBasisText(totals: Array<{ currency: string; cost: number; pnl: number }>, format: (value: number, currency: string) => string): string {
  // No holdings is not a measured zero.
  if (totals.length === 0) return 'No holdings yet';
  return totals.map((t) => (Number.isFinite(t.pnl) ? format(t.cost, t.currency) : [currencyLabel(t.currency), NO_COST.toLowerCase()].filter(Boolean).join(' '))).join(' + ');
}
