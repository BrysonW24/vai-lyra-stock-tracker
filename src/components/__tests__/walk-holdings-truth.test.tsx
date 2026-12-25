// @vitest-environment jsdom
/** Walk of 0.266.0 (13 Dec): rows 647, 515 and 645. One truth about a holding on every screen. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { takeHandOver } from '@/lib/hand-over';
import { PortfolioBuilderTable } from '@/components/onboarding/PortfolioBuilderTable';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { SimpleBook } from '@/components/simple/SimpleBook';
import { TodayView } from '@/components/today/TodayView';
import { LogTradeForm } from '@/components/trades/LogTradeForm';
import { demoDashboardData } from '@/lib/demo-data';
import type { LocalQuotes } from '@/lib/local-dashboard';
import type { DashboardData } from '@/types/scanner';

const logged = vi.fn(async () => ({ id: 'log-1' }));
vi.mock('@/lib/local-trades', async (original) => ({ ...(await original<typeof import('@/lib/local-trades')>()), addLocalTradeLog: () => logged() }));
vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }), usePathname: () => '/portfolio', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
vi.mock('@/components/GoalCockpit', () => ({ GoalCockpit: () => null }));
vi.mock('@/components/NextBestActions', () => ({ NextBestActions: () => null }));
vi.mock('@/lib/local-portfolio', async (original) => ({
  ...(await original<typeof import('@/lib/local-portfolio')>()),
  loadLocalHoldings: () => ['AAPL', 'NVDA', 'MSFT'].map((symbol) => ({ symbol, quantity: 10, averageBuyPrice: 150 })),
  PORTFOLIO_CHANGED_EVENT: 'portfolio-changed',
}));
vi.mock('@/lib/local-watchlist', async (original) => ({ ...(await original<typeof import('@/lib/local-watchlist')>()), loadLocalWatchlist: () => [], WATCHLIST_CHANGED_EVENT: 'watchlist-changed' }));
vi.mock('@/lib/onboarding-summary', async (original) => ({ ...(await original<typeof import('@/lib/onboarding-summary')>()), loadOnboardingSummary: () => null }));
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
  it('Home counts it as left out, and its row leads to Portfolio, which names it, says why and hands it over for a purchase date', async () => {
    const home = render(<SimpleBook data={data} />);
    // One unclear holding does not blank the book: NVDA and MSFT keep their total and their change.
    await waitFor(() => expect(home.container.textContent).toContain('In 2 of 3 holdings'));
    expect(home.container.textContent).toContain('US$5,800');
    expect(home.container.textContent).toContain('-0.8%-US$46');
    // Home names no holding and gives no reason: one row, and it opens Portfolio.
    expect(home.container.textContent).not.toMatch(/AAPL|Could not read|No cost saved|not priced|No total/i);
    const row = screen.getByRole('link', { name: /US\$5,800/ });
    expect(row.getAttribute('href')).toBe('/portfolio');
    home.unmount();

    // Where that row leads, for the same holdings.
    render(<PortfolioView data={data} firstView showDividends />);
    const note = await screen.findByTestId('split-unclear');
    expect(note.textContent).toContain(`${unclear}.`);
    expect(note.textContent).toContain('Add the date you bought AAPL so Lyra can check the split.');
    const way = within(note).getByRole('link', { name: 'Add purchase date for AAPL' });
    expect(way.getAttribute('href')).toBe('/holdings');
    document.addEventListener('click', (event) => event.preventDefault(), { capture: true, once: true });
    fireEvent.click(way);
    expect(takeHandOver('purchase-date')).toBe('AAPL');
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
