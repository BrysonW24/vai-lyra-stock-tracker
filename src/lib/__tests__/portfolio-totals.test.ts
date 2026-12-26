/**
 * The book from the 7 Dec feature walk: an ASX holding with no price had its cost counted and its
 * value left out, so a book that was up read as -A$3,611.90 (-72%).
 */
import { describe, expect, it } from 'vitest';
import { computeGoalProgress } from '@/lib/goal';
import { buildLocalPortfolioHoldings } from '@/lib/local-dashboard';
import { computePortfolioActions } from '@/lib/portfolio-actions';
import { bookOf, bookTotals, fxFromAudUsd, rowWeightText, totalsByCurrency } from '@/lib/portfolio-totals';
import { formatWholeCurrency } from '@/lib/format';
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
    const goal = computeGoalProgress({ equity: book.value, investedBasis: book.cost, cashAvailable: 0 , currency: 'USD' });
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
    expect(book.note).toContain('US$1,388.10 in USD');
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
    const goal = computeGoalProgress({ equity: 1388.1, investedBasis: 5000, cashAvailable: 0 , currency: 'USD' });
    expect(goal.subline).toMatch(/^Down 72\.2% on the US\$5,000\.00 you put in\. /);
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

describe('a book in two currencies with the day\'s exchange rate', () => {
  const holdings = buildLocalPortfolioHoldings(local, signals, { 'BHP.AX': { price: 45, currency: 'AUD' } });
  const fx = fxFromAudUsd(0.65, '10 Dec');

  it('names who published the rate beside its day, when the rates say', () => {
    const book = bookTotals(holdings, 'AUD', 0, { ...fx!, source: 'European Central Bank, worked out by Lyra from euro rates' });
    expect(book.note).toContain('converted at 1.5385 AUD per USD (10 Dec, European Central Bank, worked out by Lyra from euro rates).');
  });

  it('is one total in the account currency, and says the rate and the day', () => {
    const book = bookTotals(holdings, 'AUD', 0, fx);
    expect(book.currency).toBe('AUD');
    // 1,388.10 USD / 0.65 = 2,135.54 AUD, plus the 4,500 AUD holding.
    expect(book.value).toBeCloseTo(4500 + 1388.1 / 0.65, 2);
    expect(book.cost).toBeCloseTo(4000 + 1000 / 0.65, 2);
    expect(book.pnl).toBeCloseTo(book.value - book.cost, 2);
    expect(book.note).toContain('Includes US$1,388.10 converted at 1.5385 AUD per USD (10 Dec)');
    expect(book.note).toContain('10 Dec');
    expect(book.note).not.toContain('Not in this total');
    // The note only names the rate: every holding is in the total.
    expect(book.whole).toBe(true);
    // With no rate, the US dollar holding is named beside the total and is not in it.
    const apart = bookTotals(holdings, 'AUD', 0, null);
    expect(apart.note).toContain('Not in this total');
    expect(apart.whole).toBe(false);
  });

  it('says what a gain at one day\'s rate leaves out, and only when such a gain is in it', () => {
    // 1,000 US dollars paid is counted as 1,538.46 at today's 1.5385, whatever the rate was on the day.
    const said = "Your gain uses today's exchange rate for what you paid as well, so it leaves out what the rate itself has done since you bought.";
    expect(bookTotals(holdings, 'AUD', 0, fx).rateNote).toBe(said);
    // One currency, no rate, or no cost saved for the converted holding: there is no such gain.
    expect(bookTotals(holdings.slice(0, 1), 'USD', 0, fx).rateNote).toBeNull();
    expect(bookTotals(holdings, 'AUD', 0, null).rateNote).toBeNull();
    expect(bookTotals(holdings.map((h) => (h.symbol === 'NVDA' ? { ...h, averagePrice: 0 } : h)), 'AUD', 0, fx).rateNote).toBeNull();
  });

  it('works the other way, into US dollars', () => {
    const book = bookTotals(holdings, 'USD', 0, fx);
    expect(book.value).toBeCloseTo(1388.1 + 4500 * 0.65, 2);
    expect(book.note).toContain('0.6500 USD per AUD');
  });

  it('keeps the old behaviour with no rate: the other currency sits beside the total', () => {
    const book = bookTotals(holdings, 'AUD', 0, null);
    expect(book.value).toBe(4500);
    expect(book.note).toContain('no exchange rate applied');
    expect(fxFromAudUsd(null, 'x')).toBeNull();
    expect(fxFromAudUsd(0, 'x')).toBeNull();
  });

  it('names a currency it has no rate for instead of guessing one', () => {
    const eur = holdings.map((h) => (h.symbol === 'NVDA' ? { ...h, currency: 'EUR' } : h));
    const book = bookTotals(eur, 'AUD', 0, fx);
    expect(book.value).toBe(4500);
    expect(book.note).toContain('in EUR (no exchange rate applied)');
  });
});

describe('every account surface draws the same book total (row 297)', () => {
  const portfolio = buildLocalPortfolioHoldings(local, signals, { 'BHP.AX': { price: 45, currency: 'AUD' } });
  const account = { portfolio, fx: fxFromAudUsd(0.65, '10 Dec'), baseCurrency: 'AUD', cashAvailable: 0 };

  it('bookOf is the account currency, converted at the day\'s rate, with the rate in the note', () => {
    const book = bookOf(account);
    expect(book.currency).toBe('AUD');
    expect(book.value).toBeCloseTo(4500 + 1388.1 / 0.65, 2);
    expect(book.note).toContain('10 Dec');
  });

  it('is the same figure whichever surface asks, and unconverted with no rate, saying so', () => {
    expect(bookOf(account).value).toBe(bookTotals(portfolio, 'AUD', 0, account.fx).value);
    const solo = bookOf({ portfolio });
    expect(solo.note).toContain('no exchange rate applied');
  });

  it('keeps `holdings` to the book\'s own currency, so rankings and charts never sort across currencies', () => {
    expect(bookOf(account).holdings.map((h) => h.symbol)).toEqual(['BHP.AX']);
  });

  it('weights are shares of the whole total: NVDA with a CBA holding is not 100% (V5-055)', () => {
    const book = bookOf(account);
    const total = book.valued.reduce((sum, v) => sum + v.value, 0);
    expect(total).toBeCloseTo(book.value, 2);
    const nvda = book.valued.find((v) => v.holding.symbol === 'NVDA')!;
    expect(nvda.value / total).toBeLessThan(0.5);
    expect(nvda.value / total).toBeGreaterThan(0.2);
    expect(book.valued.map((v) => v.holding.symbol).sort()).toEqual(['BHP.AX', 'NVDA']);
  });
});

/** The Portfolio render's figures (portfolio.html, 15 Dec): whole dollars for book money, a whole percent of the book. */
describe('the figures a holding row draws', () => {
  it('writes book money in whole dollars, in the holding\'s currency, never as -$0', () => {
    expect(formatWholeCurrency(10078.4)).toBe('$10,078');
    expect(formatWholeCurrency(2404)).toBe('$2,404');
    expect(formatWholeCurrency(-57.6)).toBe('-$58');
    expect(formatWholeCurrency(-0.4)).toBe('$0');
    expect(formatWholeCurrency(360000, 'AUD')).toBe('A$360,000');
    expect(formatWholeCurrency(Number.NaN)).toBe('-');
  });

  it('gives a row its share of the book as a whole percent, or of its own currency in a two-currency book', () => {
    expect(rowWeightText({ portfolioWeight: 43.6, currency: 'USD' })).toBe('44% of book');
    expect(rowWeightText({ portfolioWeight: 30, currencyWeight: 61.5, currency: 'AUD' })).toBe('62% of AUD');
    // Until the split check is done there is no share to give, and the row says so.
    expect(rowWeightText({ portfolioWeight: 43.6, currency: 'USD', splitCheck: 'pending' })).toBe('Checking splits');
    expect(rowWeightText({ portfolioWeight: Number.NaN, currency: 'USD' })).toBe('-');
  });
});
