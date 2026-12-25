// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { takeHandOver } from '@/lib/hand-over';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { formatCurrency, formatWholeCurrency } from '@/lib/format';
import { saveLocalHoldings } from '@/lib/local-portfolio';
import type { DashboardData } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push() {}, refresh() {} }),
  usePathname: () => '/portfolio',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));

const dashboard = {
  mode: 'solo',
  generatedFrom: 'demo',
  portfolio: [],
  signals: [],
  latestRun: { timeframe: '1d' },
} as unknown as DashboardData;

const splitMarkets = [
  { symbol: 'NVDA', currency: 'USD' },
  { symbol: 'XYZ.AX', currency: 'AUD' },
];

beforeEach(() => {
  installMemoryStorage();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-11T02:00:00Z') });
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('/api/ticker-lookup')) {
      const { symbol } = JSON.parse(String(init?.body)) as { symbol: string };
      return Response.json({ valid: true, price: 150, changePercent: 2, currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', asOf: '2026-12-10T21:00:00Z' });
    }
    if (url === '/api/holdings/actions') {
      return Response.json({
        actions: {
          ...Object.fromEntries(splitMarkets.map(({ symbol, currency }) => [symbol, {
            currency,
            readAt: '2026-12-11T01:00:00Z',
            splits: [{ date: '2024-06-10', label: '10-for-1', factor: 10 }],
            closes: {},
            dividends: [],
          }])),
          // A name that has never split, for the book the unclear holding sits in.
          MSFT: { currency: 'USD', readAt: '2026-12-11T01:00:00Z', splits: [], closes: {}, dividends: [] },
        },
      });
    }
    return Response.json({ ok: false });
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each(splitMarkets)('Portfolio split confidence for $symbol', ({ symbol, currency }) => {
  const record = { symbol, quantity: 3, averageBuyPrice: 120 };

  it.each([
    { purchaseDate: undefined, description: 'an undated record close to the current price' },
    { purchaseDate: '2025-01-02', description: 'a record dated after the split' },
  ])('keeps value and gain for $description, with no warning', async ({ purchaseDate }) => {
    saveLocalHoldings([{ ...record, purchaseDate }]);
    const { container } = render(<PortfolioView data={dashboard} firstView showDividends />);
    const detail = screen.getByRole('region', { name: 'Dividends and splits' });
    await within(detail).findByText('No dividend listed in the last 12 months.');
    const headline = screen.getByRole('region', { name: 'Portfolio total' });
    // The gain since you bought sits beside what was paid, one tap in.
    const gain = container.querySelector('[data-book-stats]')!;
    // The headline and the phone rows draw book money in whole dollars (portfolio.html); the table keeps cents.
    await waitFor(() => expect(gain.textContent).toContain(formatWholeCurrency(90, currency)));
    const desktopRow = screen.getByRole('row', { name: new RegExp(symbol, 'i') });
    const phoneList = container.querySelector('[data-view="list"]')!;

    expect(headline.textContent).toContain(formatWholeCurrency(450, currency));
    expect(desktopRow.textContent).toContain(formatCurrency(450, currency));
    expect(desktopRow.textContent).toContain(formatCurrency(90, currency));
    expect(phoneList.textContent).toContain(formatWholeCurrency(450, currency));
    expect(phoneList.textContent).toContain('25.0% since bought');
    expect(screen.queryByText(/share count unclear/i)).toBeNull();
    expect(within(detail).queryByText(/no value or gain is shown/i)).toBeNull();
  });

  it('omits an ambiguous undated record from the headline and both layouts, including after remount', async () => {
    saveLocalHoldings([{ ...record, averageBuyPrice: 1200 }]);
    for (let mount = 0; mount < 2; mount++) {
      const { container, unmount } = render(<PortfolioView data={dashboard} firstView showDividends />);
      const detail = screen.getByRole('region', { name: 'Dividends and splits' });
      expect(await within(detail).findByText(/no value or gain is shown/i)).toBeTruthy();
      expect(screen.getByText(/left out of value, cost and gain/i).textContent).toContain(symbol);
      const headline = screen.getByRole('region', { name: 'Portfolio total' });
      expect(headline.textContent).not.toContain(formatCurrency(450, currency));
      expect(headline.textContent).not.toContain(formatCurrency(0, currency));
      const desktopRow = screen.getByRole('row', { name: new RegExp(symbol, 'i') });
      const phoneList = container.querySelector('[data-view="list"]')!;
      for (const view of [desktopRow, phoneList]) {
        expect(view.textContent).toContain('Share count unclear');
        expect(view.textContent).not.toContain(formatCurrency(450, currency));
      }
      unmount();
    }
  });
});

it('keeps the dated holding in the total when the other currency has an unresolved share count', async () => {
  saveLocalHoldings([
    { symbol: 'NVDA', quantity: 3, averageBuyPrice: 120, purchaseDate: '2025-01-02' },
    { symbol: 'XYZ.AX', quantity: 3, averageBuyPrice: 1200 },
  ]);
  const { container } = render(<PortfolioView data={{ ...dashboard, fx: { asOf: '10 Dec', usdPer: { AUD: 0.65 } } }} firstView showDividends />);
  const headline = screen.getByRole('region', { name: 'Portfolio total' });
  await screen.findByText(/left out of value, cost and gain/i);
  // The list is drawn once the prices are read, so it is looked up after the wait.
  const gain = container.querySelector('[data-book-stats]')!;
  expect(headline.textContent).toContain(formatWholeCurrency(450, 'USD'));
  expect(gain.textContent).toContain(formatWholeCurrency(90, 'USD'));
  expect(headline.textContent).not.toContain(formatWholeCurrency(450, 'AUD'));
  expect(screen.queryByTestId('book-together')).toBeNull();
});

it("names the cost of a book in two currencies as today's rate, not as what was paid, and says what the gain leaves out", async () => {
  saveLocalHoldings([
    { symbol: 'NVDA', quantity: 3, averageBuyPrice: 120, purchaseDate: '2025-01-02' },
    { symbol: 'XYZ.AX', quantity: 3, averageBuyPrice: 120, purchaseDate: '2025-01-02' },
  ]);
  const { container, unmount } = render(<PortfolioView data={{ ...dashboard, baseCurrency: 'AUD', fx: { asOf: '10 Dec', usdPer: { AUD: 0.65 } } }} firstView showDividends />);
  await screen.findByTestId('book-together');
  const labels = () => [...container.querySelectorAll('[data-book-stats] dt')].map((dt) => dt.textContent);
  expect(labels()).toContain("Cost at today's rate");
  expect(labels()).not.toContain('Cost basis');
  expect(container.querySelector('[data-gain-rate]')!.textContent).toContain('leaves out what the rate itself has done since you bought');
  unmount();
  saveLocalHoldings([{ symbol: 'NVDA', quantity: 3, averageBuyPrice: 120, purchaseDate: '2025-01-02' }]);
  const one = render(<PortfolioView data={{ ...dashboard, baseCurrency: 'AUD', fx: { asOf: '10 Dec', usdPer: { AUD: 0.65 } } }} firstView showDividends />);
  await waitFor(() => expect(one.container.querySelector('[data-book-stats]')?.textContent).toContain('Cost basis'));
  expect(one.container.querySelector('[data-gain-rate]')).toBeNull();
});

it("keeps today's change for the rest of the book, and says a purchase date settles the unclear one", async () => {
  saveLocalHoldings([
    { symbol: 'NVDA', quantity: 3, averageBuyPrice: 1200 },
    { symbol: 'MSFT', quantity: 3, averageBuyPrice: 120 },
  ]);
  render(<PortfolioView data={dashboard} firstView showDividends />);
  const note = await screen.findByTestId('split-unclear');
  expect(note.textContent).toContain('Share count unclear after a split for NVDA. Left out of value, cost and gain.');
  expect(note.textContent).toContain('Add the date you bought NVDA so Lyra can check the split.');
  const way = within(note).getByRole('link', { name: 'Add purchase date for NVDA' });
  expect(way.getAttribute('href')).toBe('/holdings');
  document.addEventListener('click', (event) => event.preventDefault(), { capture: true, once: true });
  fireEvent.click(way);
  expect(takeHandOver('purchase-date')).toBe('NVDA');
  const headline = screen.getByRole('region', { name: 'Portfolio total' });
  // MSFT alone: 3 at $150 is $450, up 2% on the day, so $8.82 of it is today's.
  await waitFor(() => expect(headline.textContent).toContain("The day's move leaves out NVDA."));
  expect(headline.textContent).toContain(formatWholeCurrency(450, 'USD'));
  // It is one holding of two, so it says so in place of a percent.
  expect(headline.textContent).toContain('On Thursday+$91 of 2 holdings');
});
