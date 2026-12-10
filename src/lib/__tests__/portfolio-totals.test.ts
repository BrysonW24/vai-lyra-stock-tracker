/**
 * The book from the 7 Dec feature walk: an ASX holding with no price had its cost counted and its
 * value left out, so a book that was up read as -A$3,611.90 (-72%).
 */
import { describe, expect, it } from 'vitest';
import { computeGoalProgress } from '@/lib/goal';
import { buildLocalPortfolioHoldings } from '@/lib/local-dashboard';
import { computePortfolioActions } from '@/lib/portfolio-actions';
import { bookTotals, totalsByCurrency } from '@/lib/portfolio-totals';
import type { SignalRow } from '@/types/scanner';

const signal = (symbol: string, close: number) => ({ symbol, close, score: 50, scoreDelta: 0, status: 'no_signal' }) as SignalRow;
const local = [
  { symbol: 'NVDA', quantity: 10, averageBuyPrice: 100 },
  { symbol: 'BHP.AX', quantity: 100, averageBuyPrice: 40 },
];
const signals = [signal('NVDA', 138.81)];

describe('a book with an unpriced holding', () => {
  const holdings = buildLocalPortfolioHoldings(local, signals);

  it('leaves it out of both cost and value, and counts it beside the total', () => {
    const book = bookTotals(holdings, 'AUD');
    expect(book.currency).toBe('USD');
    expect(book.value).toBeCloseTo(1388.1);
    expect(book.cost).toBeCloseTo(1000);
    expect(book.pnl).toBeCloseTo(388.1);
    expect(book.note).toContain('1 holding not priced: BHP.AX');
    expect(totalsByCurrency(holdings)).toHaveLength(1);
    expect(totalsByCurrency(holdings)[0].cost).toBeCloseTo(1000);
  });

  it('reads as up on the capital panel, not -72%', () => {
    const book = bookTotals(holdings, 'AUD');
    const goal = computeGoalProgress({ equity: book.value, investedBasis: book.cost, cashAvailable: 0 });
    expect(goal.totalReturnDollars).toBeCloseTo(388.1);
    expect(goal.totalReturnPct).toBeCloseTo(38.81);
  });
});

describe('a book in two currencies', () => {
  const holdings = buildLocalPortfolioHoldings(local, signals, { 'BHP.AX': { price: 45, currency: 'AUD' } });

  it('never adds them together, and says what is left out', () => {
    expect(totalsByCurrency(holdings).map((t) => [t.currency, t.value, t.cost])).toEqual([
      ['USD', 1388.1, 1000],
      ['AUD', 4500, 4000],
    ]);
    const book = bookTotals(holdings, 'AUD');
    expect(book.currency).toBe('AUD');
    expect(book.value).toBe(4500);
    expect(book.cost).toBe(4000);
    expect(book.holdings.map((h) => h.symbol)).toEqual(['BHP.AX']);
    expect(book.note).toContain('$1,388.10 in USD');
    expect(book.note).toContain('no exchange rate');
  });

  it('prices the ASX name from the quote, marked price only', () => {
    expect(holdings[1]).toMatchObject({ scanned: false, currentPrice: 45, currency: 'AUD', suggestedAction: 'Price only' });
    expect(holdings.every((h) => Number.isNaN(h.portfolioWeight))).toBe(true);
  });

  it('keeps cash in the preferred currency out of a foreign total', () => {
    const usOnly = holdings.slice(0, 1);
    expect(bookTotals(usOnly, 'AUD', 500).currency).toBe('AUD');
    expect(bookTotals(usOnly, 'AUD', 500).value).toBe(0);
  });
});

describe('a loss in the goal subline', () => {
  // The hint used to open "-$3,611.90 (-72.24%) on invested capital". It now says the loss in words
  // against the amount put in (board row 566), so "Down" carries what the minus sign did.
  it('says Down, never Up, with the amount put in', () => {
    const goal = computeGoalProgress({ equity: 1388.1, investedBasis: 5000, cashAvailable: 0 });
    expect(goal.subline).toMatch(/^Down 72\.24% on the \$5,000\.00 you put in\. /);
    expect(goal.totalReturnDollars).toBe(-3611.9);
  });
});

describe('an unscanned winner', () => {
  it('is not told it is extended: there is no signal to say so', () => {
    const holdings = buildLocalPortfolioHoldings([local[1]], [], { 'BHP.AX': { price: 60, currency: 'AUD' } });
    const [action] = computePortfolioActions({ holdings, cashAvailable: 0, equity: 6000, riskComfort: null, maxPositionPct: 100, goalBehind: false });
    expect(action.kind).toBe('take_profit');
    expect(`${action.title} ${action.detail}`).not.toMatch(/extended/);
    expect(action.detail).toContain('does not score');
  });
});
