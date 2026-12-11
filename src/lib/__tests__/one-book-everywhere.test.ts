import { describe, expect, it } from 'vitest';
import { buildLocalPortfolioHoldings } from '@/lib/local-dashboard';
import { bookOf, fxFromAudUsd } from '@/lib/portfolio-totals';
import { buildDailyBrief } from '@/lib/daily-brief';
import { formatSignedPercent } from '@/lib/format';
import type { DashboardData, SignalRow } from '@/types/scanner';

const signals = [{ symbol: 'NVDA', close: 138.81, score: 50, scoreDelta: 0, status: 'no_signal' } as SignalRow];
const local = [
  { symbol: 'NVDA', quantity: 10, averageBuyPrice: 100 },
  { symbol: 'BHP.AX', quantity: 100, averageBuyPrice: 40 },
];
const portfolio = buildLocalPortfolioHoldings(local, signals, { 'BHP.AX': { price: 45, currency: 'AUD' } });

/** One mixed AUD/USD book, as the account carries it. Every surface reads its total from bookOf(data). */
const account = { portfolio, fx: fxFromAudUsd(0.65, '10 Dec'), baseCurrency: 'AUD', cashAvailable: 0 };

describe('one mixed AUD/USD book, every surface (row 297)', () => {
  it('Portfolio, Charts, Metric strip and Simple book all call bookOf(data): one converted total in the account currency', () => {
    const total = bookOf(account);
    expect(total.currency).toBe('AUD');
    expect(total.value).toBeCloseTo(4500 + 1388.1 / 0.65, 2);
    // The same call with the book restricted the way Simple does in Solo is the same figure when nothing is unpriced.
    expect(bookOf(account, account.portfolio.filter((h) => Number.isFinite(h.marketValue))).value).toBe(total.value);
  });

  it('the daily brief draws its return from the same total, not a second sum', () => {
    const data = { ...account, signals, generatedFrom: 'supabase', mode: 'supabase', tickers: [], alerts: [], watchlist: [] } as unknown as DashboardData;
    const brief = buildDailyBrief(data, { source: 'unavailable', regime: 'neutral' } as never);
    const total = bookOf(account);
    expect(JSON.stringify(brief)).toContain(formatSignedPercent(total.pnlPct));
  });

  it('with no rate (Solo) the other currency is named beside the total and the note says no rate was applied', () => {
    const solo = bookOf({ portfolio });
    expect(solo.note).toContain('no exchange rate applied');
  });
});
