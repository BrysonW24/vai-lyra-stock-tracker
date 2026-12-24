// @vitest-environment jsdom
/**
 * Your book on Home (founder, 24 Dec: "my first impression"): the total, its latest move, and the
 * S&P 500's move beside it. What is not known is said in words, never drawn as zero or as nothing.
 */
import { cleanup, render, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleBook, indexMove } from '@/components/simple/SimpleBook';
import { demoDashboardData } from '@/lib/demo-data';
import { demoMarketContext, type MarketContextSnapshot } from '@/lib/market-context';
import type { LocalQuotes } from '@/lib/local-dashboard';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock('@/lib/local-portfolio', () => ({
  loadLocalHoldings: () => ['NVDA', 'MSFT'].map((symbol) => ({ symbol, quantity: 10, averageBuyPrice: 150 })),
  PORTFOLIO_CHANGED_EVENT: 'portfolio-changed',
}));
vi.mock('@/lib/onboarding-summary', () => ({ loadOnboardingSummary: () => null }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => undefined }));

const asOf = '2026-12-23T21:00:00Z';
let quotes: LocalQuotes = {};
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => quotes }));

const data: DashboardData = { ...demoDashboardData, mode: 'solo', signals: [], portfolio: [], watchlist: [], unavailable: false };
const live: MarketContextSnapshot = { ...demoMarketContext, source: 'live', sp500ChangePct: -0.31 };
const priced = (price: number, changePercent?: number) => ({ price, changePercent, currency: 'USD', asOf, splitsRead: 'ok' as const });

afterEach(cleanup);

describe('Your book on Home', () => {
  it("shows the book's move in dollars and percent, coloured, with the S&P 500's move beside it", async () => {
    quotes = { NVDA: priced(180, 2), MSFT: priced(400, -2) };
    const { container } = render(<SimpleBook data={data} market={live} />);
    await waitFor(() => expect(container.textContent).toContain('$5,800'));
    expect(container.textContent).toContain('-$46 (-0.79%)');
    expect(container.textContent).toContain('-0.31% S&P 500, its latest session');
    expect(container.textContent).not.toContain('not known');
    // Both falls are drawn in the falling colour.
    const falling = [...container.querySelectorAll('.text-negative-soft')].map((node) => node.textContent);
    expect(falling).toEqual(expect.arrayContaining([expect.stringContaining('-$46'), '-0.31%']));
  });

  it("says the book's move is not known when one holding's move was not read, and never shows a zero for it", async () => {
    quotes = { NVDA: priced(180, 2), MSFT: priced(400) };
    const { container } = render(<SimpleBook data={data} market={live} />);
    await waitFor(() => expect(container.textContent).toContain('$5,800'));
    expect(container.textContent).toContain('Latest move not known');
    expect(container.textContent).not.toMatch(/[+-]\$0\b|\(\+?0\.00%\)/);
    // The index is still said: it was read.
    expect(container.textContent).toContain('-0.31% S&P 500');
  });

  it('says the S&P 500 move is not known when the market read failed or carries no figure', async () => {
    quotes = { NVDA: priced(180, 2), MSFT: priced(400, -2) };
    for (const market of [undefined, { ...live, source: 'unavailable' as const }, { ...live, sp500ChangePct: null }]) {
      const { container, unmount } = render(<SimpleBook data={data} market={market} />);
      await waitFor(() => expect(container.textContent).toContain('$5,800'));
      expect(container.textContent).toContain('S&P 500 move not known');
      expect(container.textContent).not.toContain('S&P 500, its latest session');
      unmount();
    }
  });
});

describe('the index figure', () => {
  it('counts only a figure that was read: example figures show on the demo tour alone, marked as a sample', () => {
    expect(indexMove(live, false)).toEqual({ pct: -0.31, sample: false });
    expect(indexMove(demoMarketContext, false)).toBeNull();
    expect(indexMove(demoMarketContext, true)).toEqual({ pct: demoMarketContext.sp500ChangePct, sample: true });
    expect(indexMove({ ...live, sp500ChangePct: 0 }, false)).toEqual({ pct: 0, sample: false });
  });
});
