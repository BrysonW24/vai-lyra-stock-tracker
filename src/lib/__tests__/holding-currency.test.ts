import { describe, expect, it } from 'vitest';
import { currencyOf, weightText, withPortfolioWeights } from '../portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

const holding = (symbol: string, currency?: string): PortfolioHolding =>
  ({ symbol, currency, marketValue: 100, quantity: 1, averagePrice: 90, portfolioWeight: 0 }) as unknown as PortfolioHolding;

describe('the currency of a holding saved without one', () => {
  it('reads it from the listing, not a blanket US dollars', () => {
    expect(currencyOf(holding('BHP.AX'))).toBe('AUD');
    expect(currencyOf(holding('NVDA'))).toBe('USD');
    expect(currencyOf(holding('NVDA', 'EUR'))).toBe('EUR');
  });

  it('weighs an ASX name within AUD, and says "of AUD" in a two-currency book', () => {
    const rows = withPortfolioWeights([holding('BHP.AX'), holding('NVDA')]);
    expect(weightText(rows[0])).toBe('100.0% of AUD');
    expect(weightText(rows[1])).toBe('100.0% of USD');
  });
});
