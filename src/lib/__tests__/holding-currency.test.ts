import { describe, expect, it } from 'vitest';
import { formatCurrency } from '@/lib/format';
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

describe('a name Lyra cannot place (VOD.L, SHOP.TO)', () => {
  it('is its own group: never dollars, never added to USD', () => {
    expect(currencyOf(holding('VOD.L'))).toBe('unknown');
    expect(currencyOf(holding('SHOP.TO'))).toBe('unknown');
    expect(currencyOf(holding('VOD.L', 'GBP'))).toBe('GBP');
  });

  it('weighs it on its own with a plain percent, no "of X"', () => {
    const rows = withPortfolioWeights([holding('VOD.L'), holding('NVDA')]);
    expect(weightText(rows[0])).not.toMatch(/ of /);
    expect(weightText(rows[1])).toBe('100.0% of USD');
  });

  it('shows money as a plain number', () => {
    expect(formatCurrency(1234.5, 'unknown')).toBe('1,234.5');
    expect(formatCurrency(1234.5, 'AUD')).toContain('A$');
  });
});
