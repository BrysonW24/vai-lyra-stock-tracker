import { describe, expect, it } from 'vitest';
import { bookTotals, rateBetween } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

const holding = (symbol: string, currency: string, value: number, cost: number): PortfolioHolding =>
  ({ symbol, currency, marketValue: value, unrealisedPnl: value - cost, averagePrice: cost, quantity: 1, currentPrice: value } as unknown as PortfolioHolding);
const rate = { audPerUsd: 1.5, session: '2026-12-10' };

describe('one total in the account currency, with the rate and its day (row 297)', () => {
  const book = [holding('CBA.AX', 'AUD', 1000, 800), holding('NVDA', 'USD', 200, 100)];

  it('adds the US line into an Australian total at the daily rate and says so', () => {
    const total = bookTotals(book, 'AUD', 0, rate);
    expect(total.currency).toBe('AUD');
    expect(total.value).toBeCloseTo(1300);
    expect(total.cost).toBeCloseTo(950);
    expect(total.note).toContain('1.5000 AUD per USD');
    expect(total.note).toContain('2026-12-10');
    expect(total.holdings.map((h) => h.symbol)).toEqual(['CBA.AX', 'NVDA']);
  });

  it('keeps the old behaviour with no rate: the foreign line is named, not added', () => {
    const total = bookTotals(book, 'AUD', 0, null);
    expect(total.value).toBeCloseTo(1000);
    expect(total.note).toContain('no exchange rate applied');
  });

  it('only converts the USD/AUD pair', () => {
    expect(rateBetween('USD', 'AUD', rate)).toBe(1.5);
    expect(rateBetween('AUD', 'USD', rate)).toBeCloseTo(1 / 1.5);
    expect(rateBetween('GBP', 'AUD', rate)).toBeNull();
    expect(rateBetween('USD', 'AUD', { audPerUsd: 0, session: 'x' })).toBeNull();
  });
});
