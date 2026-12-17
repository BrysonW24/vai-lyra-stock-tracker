// @vitest-environment jsdom
import type React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { LIST_UNTIL, TABLE_FROM } from '@/components/tables/fit';
import { saveLocalHoldings } from '@/lib/local-portfolio';
import type { DashboardData } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push() {}, refresh() {} }),
  usePathname: () => '/portfolio',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
// The row's name link is a plain anchor here; what is tested is which view the page draws.
vi.mock('next/link', () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: { href: string; children: React.ReactNode; prefetch?: boolean } & Record<string, unknown>) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

const dashboard = {
  mode: 'solo',
  generatedFrom: 'demo',
  portfolio: [],
  signals: [],
  latestRun: { timeframe: '1d' },
} as unknown as DashboardData;

beforeEach(() => {
  installMemoryStorage();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-11T02:00:00Z') });
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('/api/ticker-lookup')) {
      const { symbol } = JSON.parse(String(init?.body)) as { symbol: string };
      return Response.json({ valid: true, price: 150, currency: 'USD', symbol });
    }
    if (url === '/api/holdings/actions') {
      return Response.json({
        actions: {
          NVDA: { currency: 'USD', readAt: '2026-12-11T01:00:00Z', splits: [{ date: '2024-06-10', label: '10-for-1', factor: 10 }], closes: {}, dividends: [] },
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

const views = (container: HTMLElement) => ({
  table: container.querySelector<HTMLElement>('[data-view="table"]')!,
  list: container.querySelector<HTMLElement>('[data-view="list"]')!,
});

describe('Portfolio follows the Simple and Full view switch, as Watchlist does', () => {
  it('in Simple view keeps the one list at every width and the wide table out of sight', async () => {
    saveLocalHoldings([{ symbol: 'MSFT', quantity: 10, averageBuyPrice: 100 }]);
    const { container } = render(<PortfolioView data={dashboard} firstView simple showDividends={false} />);
    await waitFor(() => expect(container.querySelector('[data-view="list"] > li')).not.toBeNull());
    const { table, list } = views(container);

    expect(table.classList.contains('hidden')).toBe(true);
    for (const cls of TABLE_FROM.split(' ').filter((c) => c !== 'hidden')) expect(table.classList.contains(cls)).toBe(false);
    for (const cls of LIST_UNTIL.split(' ')) expect(list.classList.contains(cls)).toBe(false);
    // The heading bar over the table (its name, its provenance sentence, its column switch) goes with it.
    expect(screen.getByText('Portfolio holdings').closest('div.border-b')?.classList.contains('hidden')).toBe(true);
    // Every action stays: the row still opens to its plan, edit and remove.
    expect(screen.getByRole('button', { name: 'MSFT details' })).toBeTruthy();
  });

  it('in Full view (the default for other callers) still hands the wide box to the table', async () => {
    saveLocalHoldings([{ symbol: 'MSFT', quantity: 10, averageBuyPrice: 100 }]);
    const { container } = render(<PortfolioView data={dashboard} firstView showDividends={false} />);
    await waitFor(() => expect(container.querySelector('[data-view="list"] > li')).not.toBeNull());
    const { table, list } = views(container);

    for (const cls of TABLE_FROM.split(' ')) expect(table.classList.contains(cls)).toBe(true);
    for (const cls of LIST_UNTIL.split(' ')) expect(list.classList.contains(cls)).toBe(true);
  });
});

describe('A holding whose share count is unclear', () => {
  it('names the doubt without an empty weight figure on its row', async () => {
    // Undated and far from today's price after a 10-for-1 split: Lyra cannot tell which share count it is.
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 3, averageBuyPrice: 1200 }]);
    const { container } = render(<PortfolioView data={dashboard} firstView simple showDividends={false} />);
    await waitFor(() => expect(container.querySelector('[data-view="list"]')?.textContent).toContain('Share count unclear'));
    const row = container.querySelector<HTMLElement>('[data-view="list"] > li')!;
    const pieces = [...row.querySelectorAll('span')].map((span) => span.textContent?.trim());

    expect(pieces).not.toContain('-');
  });
});
