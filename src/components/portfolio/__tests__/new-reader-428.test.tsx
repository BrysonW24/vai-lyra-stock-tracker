// @vitest-environment jsdom
/** Row 428 (V4-037): there is one place to add; the page itself carries no second add or import link. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';

let portfolio: unknown[] = [];
// The page reads the Simple or Full view cookie; outside a request there is none (Simple).
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/portfolio/PortfolioView', () => ({ PortfolioView: () => null }));
// The page also asks for the Look around sample, which is null for everyone but a visitor on Look around.
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ ...demoDashboardData, portfolio, unavailable: false }), getSampleBook: async () => null }));

import PortfolioPage from '@/app/portfolio/page';

afterEach(cleanup);

describe('Portfolio page', () => {
  it('offers no second Add, change or import link when there are no holdings', async () => {
    portfolio = [];
    render(await PortfolioPage());
    expect(screen.queryByText('Add, change or import holdings')).toBeNull();
  });
  it('offers none with a book either: each row edits its own, and one button adds', async () => {
    portfolio = [{ symbol: 'NVDA' }];
    render(await PortfolioPage());
    expect(screen.queryByText('Add, change or import holdings')).toBeNull();
  });
});
