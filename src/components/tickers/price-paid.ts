import { currencyOf, hasCost } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

/**
 * What the reader paid a share for one name, for the line on the stock page's chart: the cost of every lot over the
 * shares held. Null when it cannot be said as one true price: no lot, a lot with no cost saved, a share count in
 * doubt across a split, or lots saved in a currency other than the chart's.
 */
export function pricePaid(holdings: readonly PortfolioHolding[], symbol: string, chartCurrency: string | undefined): number | null {
  const upper = symbol.toUpperCase();
  const lots = holdings.filter((holding) => holding.symbol.toUpperCase() === upper && holding.retired !== true);
  if (lots.length === 0 || !chartCurrency) return null;
  if (lots.some((lot) => !hasCost(lot) || !(lot.quantity > 0))) return null;
  if (lots.some((lot) => lot.splitCheck === 'pending' || lot.splitCheck === 'failed' || Boolean(lot.splitUnclear))) return null;
  if (lots.some((lot) => currencyOf(lot) !== chartCurrency)) return null;
  const shares = lots.reduce((sum, lot) => sum + lot.quantity, 0);
  const cost = lots.reduce((sum, lot) => sum + lot.quantity * lot.averagePrice, 0);
  const paid = cost / shares;
  return Number.isFinite(paid) && paid > 0 ? paid : null;
}
