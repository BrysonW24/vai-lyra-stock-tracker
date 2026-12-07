// @vitest-environment jsdom
/** A holding bought before a split must not read as a loss while the split history is still out. */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/market/corporate-actions', () => ({ readHoldingActions: async () => ({ NVDA: null }) }));

import { MetricStrip } from '@/components/MetricStrip';
import { computeGoalProgress } from '@/lib/goal';
import { withSplits } from '@/lib/holding-splits-server';
import { buildLocalPortfolioHoldings, type LocalQuotes } from '@/lib/local-dashboard';
import { computePortfolioActions } from '@/lib/portfolio-actions';
import { compareWithIndex } from '@/lib/portfolio-frame';
import { bookTotals } from '@/lib/portfolio-totals';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

// 10 shares paid at the old price; today's price is restated for a 10-for-1 split.
const record = [{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 481, purchaseDate: '2024-01-02' }];
const build = (quote: LocalQuotes[string]) => buildLocalPortfolioHoldings(record, [], { NVDA: quote }, { awaitSplits: true });
const alerts = (holdings: PortfolioHolding[]) => computePortfolioActions({ holdings }).map((a) => `${a.kind} ${a.title} ${a.detail}`).join(' ');
const tiles = (portfolio: PortfolioHolding[]) =>
  renderToStaticMarkup(createElement(MetricStrip, { data: { mode: 'solo', portfolio, signals: [], watchlist: [], latestRun: { timeframe: '1d' } } as unknown as DashboardData }));

describe('until the splits are known', () => {
  it('shows the value, and no gain, percentage or loss alert', () => {
    const holdings = build({ price: 139, currency: 'USD' });
    const [row] = holdings;
    expect(row!.splitCheck).toBe('pending');
    expect(row!.marketValue).toBe(1390);
    expect(row!.unrealisedPnl).toBeNaN();
    expect(row!.unrealisedPnlPercent).toBeNaN();
    expect(alerts(holdings)).not.toMatch(/cut_loss|-\d/);

    const book = bookTotals(holdings);
    expect(book.pnl).toBeNaN();
    expect(book.noGain).toBe('Checking splits');
    const goal = computeGoalProgress({ equity: book.value, investedBasis: book.cost, uncostedValue: book.uncostedValue, noReturn: book.noGain });
    expect(goal.returnKnown).toBe(false);
    expect(goal.subline).toContain('Checking splits');
    expect(tiles(holdings)).toContain('Checking splits');
    expect(tiles(holdings)).not.toMatch(/-\d+\.\d%/);
  });

  it('draws the gain once the history is in', () => {
    const split = { state: 'before' as const, factor: 10, splits: [{ date: '2024-06-10', factor: 10, label: '10-for-1' }] };
    const [row] = build({ price: 139, currency: 'USD', splitsRead: 'ok', split });
    expect(row!.splitCheck).toBeUndefined();
    expect(row!.unrealisedPnlPercent).toBeGreaterThan(100);
  });

  it('says the figure may miss a split when the read failed, and raises no loss alert', () => {
    const holdings = build({ price: 139, currency: 'USD', splitsRead: 'failed' });
    expect(holdings[0]!.splitCheck).toBe('failed');
    expect(bookTotals(holdings).gainNote).toBe('Share splits could not be read for NVDA: the gain may not account for a split.');
    expect(alerts(holdings)).not.toContain('cut_loss');
    expect(tiles(holdings)).toContain('Splits unchecked');
    expect(tiles(holdings)).not.toMatch(/-\d+\.\d%/);

    const book = bookTotals(holdings);
    const goal = computeGoalProgress({ equity: book.value, investedBasis: book.cost, returnDoubted: book.doubted });
    expect(goal.returnDoubted).toBe(true);
    expect(goal.subline).toContain('(split unchecked)');
    const series = { dates: ['2024-01-02', '2024-07-01'], closes: [100, 110] };
    expect(compareWithIndex(holdings, { USD: series })).toEqual([]);
  });

  it('marks an account holding whose history could not be read', async () => {
    const [row] = await withSplits(build({ price: 139, currency: 'USD', splitsRead: 'ok' }), new Set());
    expect(row!.splitCheck).toBe('failed');
  });

  it.each(['pending', 'failed'] as const)('draws no weight or cash-share notice while a split is %s', (splitCheck) => {
    // NVDA is worth 10x what its old-share count says, so AMD is not really most of this book.
    const [nvda] = build({ price: 139, currency: 'USD', splitsRead: 'ok' });
    const amd = { ...nvda!, symbol: 'AMD', marketValue: 9000, portfolioWeight: 87, unrealisedPnl: 0, unrealisedPnlPercent: 0 };
    const input = { holdings: [{ ...nvda!, portfolioWeight: 13, unrealisedPnlPercent: 0, splitCheck }, amd], cashAvailable: 50_000, equity: 60_390 };
    for (const direct of [false, true]) {
      const text = computePortfolioActions({ ...input, direct }).map((a) => `${a.kind} ${a.title} ${a.detail}`).join(' ');
      expect(text).not.toMatch(/trim_concentration|deploy_cash|% of your|within plan|over the single/);
      expect(text).toContain('Nothing flagged yet');
    }
    const checked = computePortfolioActions({ ...input, holdings: [{ ...nvda!, portfolioWeight: 13, unrealisedPnlPercent: 0 }, amd] });
    expect(checked.map((a) => a.kind)).toContain('trim_concentration');
  });
});
