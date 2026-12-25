// @vitest-environment jsdom
/** Walk of 0.266.0 (13 Dec): rows 647, 515 and 645. One truth about a holding on every screen. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { takeHandOver } from '@/lib/hand-over';
import { PortfolioBuilderTable } from '@/components/onboarding/PortfolioBuilderTable';
import { SimpleBook } from '@/components/simple/SimpleBook';
import { TodayView } from '@/components/today/TodayView';
import { LogTradeForm } from '@/components/trades/LogTradeForm';
import { demoDashboardData } from '@/lib/demo-data';
import type { LocalQuotes } from '@/lib/local-dashboard';
import type { DashboardData } from '@/types/scanner';

const logged = vi.fn(async () => ({ id: 'log-1' }));
vi.mock('@/lib/local-trades', () => ({ addLocalTradeLog: () => logged() }));
vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('@/components/GoalCockpit', () => ({ GoalCockpit: () => null }));
vi.mock('@/components/NextBestActions', () => ({ NextBestActions: () => null }));
vi.mock('@/lib/local-portfolio', () => ({
  loadLocalHoldings: () => ['AAPL', 'NVDA', 'MSFT'].map((symbol) => ({ symbol, quantity: 10, averageBuyPrice: 150 })),
  PORTFOLIO_CHANGED_EVENT: 'portfolio-changed',
}));
vi.mock('@/lib/local-watchlist', () => ({ loadLocalWatchlist: () => [], WATCHLIST_CHANGED_EVENT: 'watchlist-changed' }));
vi.mock('@/lib/onboarding-summary', () => ({ loadOnboardingSummary: () => null }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => undefined }));

const asOf = '2026-12-12T20:00:00Z';
const priced = (price: number, changePercent: number) => ({ price, changePercent, currency: 'USD', asOf, splitsRead: 'ok' as const });
const quotes: LocalQuotes = {
  AAPL: { ...priced(600, -1), split: { state: 'unknown', factor: 4, splits: [{ date: '2020-08-31', factor: 4, label: '4-for-1' }] } },
  NVDA: priced(180, 2),
  MSFT: priced(400, -2),
};
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => quotes }));

const data: DashboardData = { ...demoDashboardData, mode: 'solo', signals: [], portfolio: [], watchlist: [], unavailable: false };
const unclear = 'Share count unclear after a split for AAPL. Left out of value, cost and gain';

afterEach(cleanup);

describe('a holding whose share count cannot be told across a split (row 647)', () => {
  it('Home says what Portfolio says, not a failed price read or a missing cost', async () => {
    const { container } = render(<SimpleBook data={data} />);
    await waitFor(() => expect(container.textContent).toContain(unclear));
    // One unclear holding does not blank the book: NVDA and MSFT keep their total and their change.
    expect(container.textContent).not.toContain('No total until every holding can be valued.');
    expect(container.textContent).toContain('$5,800');
    expect(container.textContent).toContain('-$46 (-0.79%)');
    // And it says what settles it, with the way there.
    expect(container.textContent).toContain('Add the date you bought AAPL so Lyra can check the split.');
    const way = screen.getByRole('link', { name: 'Add purchase date for AAPL' });
    expect(way.getAttribute('href')).toBe('/holdings');
    document.addEventListener('click', (event) => event.preventDefault(), { capture: true, once: true });
    fireEvent.click(way);
    expect(takeHandOver('purchase-date')).toBe('AAPL');
    expect(container.textContent).not.toMatch(/Could not read AAPL|No cost saved|not priced/i);
  });

  it('Today counts the same three holdings and gives the same reason', async () => {
    render(
      <TodayView
        data={data}
        profile={{ baseCurrency: 'USD', cash: 0, monthlyContribution: null, targetAmount: null, primaryGoal: null, riskComfort: null, maxPositionPct: null }}
        events={[]}
        calendarSource="sample"
        signedIn={false}
        nowIso="2026-12-13T00:00:00Z"
      />,
    );
    await waitFor(() => expect(screen.getByText(/in 2 of 3 holdings\. 1 up, 2 down/)).toBeTruthy());
    expect(document.body.textContent).toContain(unclear);
    expect(document.body.textContent).not.toContain('not priced: AAPL');
  });
});

describe('the trade form and setup (rows 515, 645)', () => {
  it('refuses 1e3 shares with a reason and logs nothing', () => {
    render(<LogTradeForm />);
    fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'NVDA' } });
    fireEvent.change(screen.getByLabelText(/^Shares/), { target: { value: '1e3' } });
    fireEvent.change(screen.getByLabelText(/^Price per share/), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log trade' }));
    expect(screen.getByText('Write the number of shares in digits, such as 1000 or 2.5.')).toBeTruthy();
    expect(logged).not.toHaveBeenCalled();
  });

  it('shows the full code of a saved and a new holding', () => {
    const { container } = render(
      <PortfolioBuilderTable portfolio={[{ symbol: 'BHP.AX' }]} held={new Set(['CBA.AX'])} showSavedHoldings onChange={() => {}} onNext={() => {}} />,
    );
    expect(container.textContent).toContain('BHP.AX');
    expect(container.textContent).toContain('CBA.AX');
  });
});
