import type { PortfolioHolding } from '@/types/scanner';

/**
 * Book totals that survive real books: a holding with no price (NaN) is left out rather than
 * poisoning the sum, and currencies are never added together - there is no FX rate here.
 */
export function finiteSum(values: number[]): number {
  return values.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);
}

export interface CurrencyTotal {
  currency: string;
  value: number;
  pnl: number;
  /** Fee-inclusive cost of every holding in this currency, priced or not. */
  cost: number;
}

export function totalsByCurrency(holdings: PortfolioHolding[]): CurrencyTotal[] {
  const groups = new Map<string, PortfolioHolding[]>();
  for (const holding of holdings) {
    const currency = holding.currency ?? 'USD';
    groups.set(currency, [...(groups.get(currency) ?? []), holding]);
  }
  return [...groups].map(([currency, rows]) => ({
    currency,
    value: finiteSum(rows.map((row) => row.marketValue)),
    pnl: finiteSum(rows.map((row) => row.unrealisedPnl)),
    cost: finiteSum(rows.map((row) => row.averagePrice * row.quantity + (row.brokerageFee ?? 0))),
  }));
}

/** Weight of each priced holding within its own currency; the worker's weight wins when set. */
export function withPortfolioWeights(holdings: PortfolioHolding[]): PortfolioHolding[] {
  const totals = new Map(totalsByCurrency(holdings).map((total) => [total.currency, total.value]));
  const mixed = totals.size > 1;
  return holdings.map((holding) => {
    const total = totals.get(holding.currency ?? 'USD') ?? 0;
    const computed = total > 0 ? (holding.marketValue / total) * 100 : Number.NaN;
    // With two currencies a weight "of the book" is not knowable without FX.
    return { ...holding, portfolioWeight: mixed ? Number.NaN : holding.portfolioWeight > 0 ? holding.portfolioWeight : computed };
  });
}
