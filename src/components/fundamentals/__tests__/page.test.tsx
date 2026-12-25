// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const readSecFundamentals = vi.fn();
vi.mock('@/lib/sec/read', () => ({ readSecFundamentals: () => readSecFundamentals() }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));

import FundamentalsPage from '@/app/fundamentals/page';

afterEach(cleanup);

/** The page's words: a line's last words are kept together with a no-break space. */
const shownText = () => (document.body.textContent ?? '').replace(/\u00a0/g, ' ');

describe('/fundamentals page', () => {
  it('draws the Could not load frame when SEC answered for no name: one red notice, Try again, nothing in its place', async () => {
    readSecFundamentals.mockResolvedValue({ rows: [{ symbol: 'NVDA', name: 'Nvidia', state: 'failed' }, { symbol: 'AAPL', name: 'Apple', state: 'failed' }], pending: 0 });
    render(await FundamentalsPage());
    expect(screen.getByRole('heading', { name: 'Company figures' })).toBeTruthy();
    expect(shownText()).toContain('Could not load');
    expect(shownText()).not.toContain('Latest annual figures, as filed');
    const notice = screen.getByRole('alert');
    expect(notice.textContent?.replace(/\u00a0/g, ' ')).toContain('This page did not load.');
    expect(notice.textContent?.replace(/\u00a0/g, ' ')).toContain('Nothing is shown rather than something out of date.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(shownText()).toContain('Figures: SEC EDGAR, no earlier read kept');
    expect(screen.getByRole('link', { name: 'How it works' })).toBeTruthy();
    // Nothing stands in for the figures: no table, no company, no figure.
    expect(screen.queryByRole('table')).toBeNull();
    expect(shownText()).not.toMatch(/NVDA|Apple|\$\d/);
  });

  it('shows the figures that were read when only some names failed, and names the ones that did not answer', async () => {
    readSecFundamentals.mockResolvedValue({
      rows: [
        { symbol: 'AAPL', name: 'Apple', state: 'ok', readAt: '2026-12-23T00:06:00Z', figures: { form: '10-K', filed: '2026-11-03', periodEnd: '2026-09-26', revenue: 479e9, revenueGrowth: 15.1, grossMargin: 48.8, operatingMargin: 33, netIncome: 132e9, freeCashFlow: 136e9, cash: 36.3e9, longTermDebt: 78.1e9 } },
        { symbol: 'NVDA', name: 'Nvidia', state: 'failed' },
      ],
      pending: 0,
    });
    render(await FundamentalsPage());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(shownText()).toContain('Latest annual figures, as filed');
    expect(shownText()).toContain('$479B');
    expect(shownText()).toContain('SEC did not answer for: NVDA.');
  });
});
