import { describe, expect, it } from 'vitest';
import { addPurchaseDateHref, splitUnclearFix, splitUnclearNote, splitUnresolved } from '@/lib/portfolio-totals';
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

  it('offers no date link for a name bought more than once, and names it once', () => {
    // Two AAPL purchases are two rows. A form opened on one would save in place of both.
    const lots = [holding('AAPL'), holding('AAPL', { quantity: 5 }), holding('NVDA')];
    const fix = splitUnclearFix(lots, lots);
    expect(fix.needDate).toEqual(['NVDA']);
    expect(fix.lines).toEqual([
      'Add the date you bought NVDA so Lyra can check the split.',
      'AAPL was bought more than once, so a date cannot be added to it here.',
      'Remove it, then add each purchase again with its date.',
    ]);
    expect(splitUnclearNote(lots)).toBe('Share count unclear after a split for AAPL, NVDA. Left out of value, cost and gain');
  });

  it('counts lots across the whole book, not only the unclear rows', () => {
    // One AAPL lot is unclear and the other is valued: it is still a name with two rows.
    const book = [holding('AAPL'), holding('AAPL', { splitUnclear: false, marketValue: 900 })];
    expect(splitUnclearFix(book.filter(splitUnresolved), book).needDate).toEqual([]);
  });
});
