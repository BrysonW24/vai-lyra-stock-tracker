import { formatCurrency, formatPercent } from '@/lib/format';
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
  /** Fee-inclusive cost of the same holdings `value` covers. */
  cost: number;
}

const currencyOf = (holding: PortfolioHolding) => holding.currency ?? 'USD';
const costOf = (holding: PortfolioHolding) => holding.averagePrice * holding.quantity + (holding.brokerageFee ?? 0);

/** A holding with no price is left out of value AND cost: counting one side reads as a loss. */
export function isPriced(holding: PortfolioHolding): boolean {
  return Number.isFinite(holding.marketValue);
}

export function totalsByCurrency(holdings: PortfolioHolding[]): CurrencyTotal[] {
  const groups = new Map<string, PortfolioHolding[]>();
  for (const holding of holdings.filter(isPriced)) {
    groups.set(currencyOf(holding), [...(groups.get(currencyOf(holding)) ?? []), holding]);
  }
  return [...groups].map(([currency, rows]) => ({
    currency,
    value: finiteSum(rows.map((row) => row.marketValue)),
    pnl: finiteSum(rows.map((row) => row.unrealisedPnl)),
    cost: finiteSum(rows.map(costOf)),
  }));
}

/** "1 holding not priced: BHP.AX", or null when everything has a price. */
export function unpricedNote(holdings: PortfolioHolding[]): string | null {
  const missing = holdings.filter((holding) => !isPriced(holding)).map((holding) => holding.symbol);
  if (missing.length === 0) return null;
  return `${missing.length} holding${missing.length === 1 ? '' : 's'} not priced: ${missing.join(', ')}`;
}

export interface Book extends CurrencyTotal {
  pnlPct: number;
  /** The holdings the figures cover. */
  holdings: PortfolioHolding[];
  /** What the figures leave out, in plain words; null when they cover the whole book. */
  note: string | null;
}

/**
 * One total for the surfaces that can only show one. It is in the preferred (cash) currency when the
 * book has anything in it, otherwise in the currency the holdings are actually in. No exchange rate
 * is applied: other currencies are named beside the total instead.
 */
export function bookTotals(holdings: PortfolioHolding[], preferred = 'USD', cash = 0): Book {
  const totals = totalsByCurrency(holdings);
  const currency =
    cash > 0 || totals.some((total) => total.currency === preferred) ? preferred : (totals[0]?.currency ?? preferred);
  const own = totals.find((total) => total.currency === currency) ?? { currency, value: 0, pnl: 0, cost: 0 };
  const others = totals
    .filter((total) => total.currency !== currency)
    .map((total) => `${formatCurrency(total.value, total.currency)} in ${total.currency} (no exchange rate applied)`);
  const left = [...others, unpricedNote(holdings)].filter(Boolean);
  return {
    ...own,
    pnlPct: own.cost > 0 ? (own.pnl / own.cost) * 100 : Number.NaN,
    holdings: holdings.filter((holding) => isPriced(holding) && currencyOf(holding) === currency),
    note: left.length > 0 ? `Not in this total: ${left.join('; ')}` : null,
  };
}

/** Weight of each priced holding within its own currency; the worker's weight wins when set. */
export function withPortfolioWeights(holdings: PortfolioHolding[]): PortfolioHolding[] {
  const totals = new Map(totalsByCurrency(holdings).map((total) => [total.currency, total.value]));
  const mixed = totals.size > 1;
  return holdings.map((holding) => {
    const total = totals.get(holding.currency ?? 'USD') ?? 0;
    const computed = total > 0 ? (holding.marketValue / total) * 100 : Number.NaN;
    // With two currencies a weight "of the book" is not knowable without FX.
    if (mixed) return { ...holding, portfolioWeight: Number.NaN, currencyWeight: computed };
    return { ...holding, portfolioWeight: holding.portfolioWeight > 0 ? holding.portfolioWeight : computed, currencyWeight: undefined };
  });
}

/** The weight as shown: "40.0%", or "62.0% of USD" when two currencies are held, or "-". */
export function weightText(holding: Pick<PortfolioHolding, 'portfolioWeight' | 'currencyWeight' | 'currency'>): string {
  const own = holding.currencyWeight;
  return own !== undefined && Number.isFinite(own) ? `${formatPercent(own)} of ${holding.currency ?? 'USD'}` : formatPercent(holding.portfolioWeight);
}
