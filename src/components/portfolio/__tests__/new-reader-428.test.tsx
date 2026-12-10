// @vitest-environment jsdom
/** Row 428 (V4-037): a new reader with no holdings has one place to add; the edit link appears once there is a book. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';

let portfolio: unknown[] = [];
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/portfolio/PortfolioView', () => ({ PortfolioView: () => null }));
vi.mock('@/components/portfolio/DividendsPanel', () => ({ DividendsPanel: () => null }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ ...demoDashboardData, portfolio, unavailable: false }) }));

import PortfolioPage from '@/app/portfolio/page';

afterEach(cleanup);

describe('Portfolio page', () => {
  it('offers no second Add, change or import link when there are no holdings', async () => {
    portfolio = [];
    render(await PortfolioPage());
    expect(screen.queryByText('Add, change or import holdings')).toBeNull();
  });
  it('offers it once there is a book', async () => {
    portfolio = [{ symbol: 'NVDA' }];
    render(await PortfolioPage());
    expect(screen.getByText('Add, change or import holdings').getAttribute('href')).toBe('/holdings');
  });
});
