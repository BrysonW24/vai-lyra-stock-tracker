import { describe, expect, it } from 'vitest';
import { addPurchaseDateHref, splitUnclearFix, splitUnresolved } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

const holding = (symbol: string, extra: Partial<PortfolioHolding> = {}): PortfolioHolding =>
  ({ symbol, quantity: 12, averagePrice: 232, marketValue: Number.NaN, unrealisedPnl: Number.NaN, unrealisedPnlPercent: Number.NaN, portfolioWeight: Number.NaN, splitUnclear: true, ...extra }) as PortfolioHolding;

describe('what settles a share count that is unclear after a split', () => {
  it('asks for the purchase date when there is none, and names the holding to open', () => {
    expect(splitUnclearFix([holding('AAPL')])).toEqual({
      lines: ['Add the date you bought AAPL so Lyra can check the split.'],
      needDate: ['AAPL'],
    });
    expect(addPurchaseDateHref('BHP.AX')).toBe('/holdings?date=BHP.AX');
  });

  it('does not ask for a date that is already saved', () => {
    const fix = splitUnclearFix([holding('AAPL', { purchaseDate: '2019-03-01' })]);
    expect(fix.needDate).toEqual([]);
    expect(fix.lines).toEqual(['The price saved for AAPL fits neither side of the split.', "Save it again in today's shares and price."]);
  });

  it('says nothing for a book with no unclear holding', () => {
    expect(splitUnclearFix([holding('NVDA', { splitUnclear: false, marketValue: 100 })])).toEqual({ lines: [], needDate: [] });
  });

  it('counts a holding as unresolved only when it has no value', () => {
    expect(splitUnresolved(holding('AAPL'))).toBe(true);
    expect(splitUnresolved(holding('AAPL', { marketValue: 100 }))).toBe(false);
  });
});
