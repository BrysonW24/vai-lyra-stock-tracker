// @vitest-environment jsdom
/** A holding saved without what was paid for it has a value and no gain. */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));

import { SimpleBook } from '@/components/simple/SimpleBook';
import { buildSoloDeviceGrounding } from '@/lib/ai/chat-context';
import { computeGoalProgress } from '@/lib/goal';
import { buildLocalPortfolioHoldings } from '@/lib/local-dashboard';
import { computePortfolioActions } from '@/lib/portfolio-actions';
import { bookTotals, noCostNote } from '@/lib/portfolio-totals';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

const holding = (over: Partial<PortfolioHolding>): PortfolioHolding =>
  ({
    symbol: 'PAID',
    quantity: 10,
    averagePrice: 100,
    currentPrice: 110,
    marketValue: 1100,
    unrealisedPnl: 100,
    unrealisedPnlPercent: 10,
    portfolioWeight: 10,
    signalScore: 50,
    scoreDelta: 0,
    signalStatus: 'neutral',
    riskState: 'neutral',
    ...over,
  }) as PortfolioHolding;

// What a row built before this change carried: the whole value as gain.
const free = holding({ symbol: 'FREE', averagePrice: 0, marketValue: 5000, unrealisedPnl: 5000, unrealisedPnlPercent: 0 });

describe('no cost saved', () => {
  it('leaves the holding out of gain and keeps it in value, with one line saying so', () => {
    const book = bookTotals([holding({}), free]);
    expect(book.value).toBe(6100);
    expect(book.pnl).toBe(100);
    expect(book.pnlPct).toBe(10);
    expect(book.uncostedValue).toBe(5000);
    expect(book.gainNote).toBe('1 holding has no cost saved: FREE - left out of gain.');
    expect(noCostNote([holding({})])).toBeNull();
  });

  it('has no gain at all when no holding has a cost', () => {
    const book = bookTotals([free]);
    expect(book.value).toBe(5000);
    expect(book.pnl).toBeNaN();
    expect(book.pnlPct).toBeNaN();
    const goal = computeGoalProgress({ equity: book.value, investedBasis: book.cost, uncostedValue: book.uncostedValue });
    expect(goal.returnKnown).toBe(false);
    expect(goal.subline).toContain('No cost saved, so no gain to show');
  });

  it('keeps the value out of the return on invested capital', () => {
    const book = bookTotals([holding({}), free]);
    const goal = computeGoalProgress({ equity: book.value, investedBasis: book.cost, uncostedValue: book.uncostedValue });
    expect(goal.totalReturnDollars).toBe(100);
    expect(goal.totalReturnPct).toBe(10);
  });

  it('tells the copilot there is no cost, never an average of zero', () => {
    const text = buildSoloDeviceGrounding(
      { holdings: [{ symbol: 'ZZZZ', quantity: 10, averageBuyPrice: 0 }], watchlist: [] },
      { signals: [] } as unknown as DashboardData,
    );
    expect(text).toContain('no cost saved');
    expect(text).not.toContain('average ');
  });

  it('builds a device holding with no gain and no percentage', () => {
    const [row] = buildLocalPortfolioHoldings(
      [{ symbol: 'ZZZZ', quantity: 10, averageBuyPrice: 0 }],
      [],
      { ZZZZ: { price: 50, currency: 'USD' } },
    );
    expect(row!.marketValue).toBe(500);
    expect(row!.unrealisedPnl).toBeNaN();
    expect(row!.unrealisedPnlPercent).toBeNaN();
  });

  it.each(['invalidated', 'elevated_risk', 'overextended', 'opportunity'] as const)('puts no percentage on a %s card', (riskState) => {
    for (const direct of [false, true]) {
      const actions = computePortfolioActions({ holdings: [holding({ symbol: 'FREE', averagePrice: 0, unrealisedPnl: Number.NaN, unrealisedPnlPercent: Number.NaN, riskState })], direct });
      const text = actions.map((a) => `${a.title} ${a.detail}`).join(' ');
      expect(text).not.toMatch(/NaN|[+-]\d+(\.\d+)?% (on|and)|\(\)|\([+-]?\d+(\.\d+)?%/);
      expect(actions.every((a) => Number.isFinite(a.priority))).toBe(true);
      if (riskState !== 'opportunity') expect(text).toContain('No cost saved');
    }
  });

  it('the Home book shows the worth alone, never a gain against a cost that was not saved', () => {
    const html = renderToStaticMarkup(createElement(SimpleBook, { data: { mode: 'supabase', generatedFrom: 'supabase', portfolio: [free], signals: [] } as unknown as DashboardData }));
    expect(html).toContain('US$5,000');
    expect(html).not.toContain('>Value<');
    expect(html).not.toContain('0.0%');
    expect(html).not.toContain('+US$5,000');
  });
});
