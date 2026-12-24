// @vitest-environment jsdom
/** A failed read of the filings is an error with Try again, never the hand-typed roster in its place. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const read = vi.fn();
vi.mock('@/lib/investor-filings', () => ({ getInvestorsRead: () => read() }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/investors/InvestorRadar', () => ({ InvestorRadar: () => <p>the roster</p> }));
vi.mock('@/components/TryAgain', () => ({ TryAgain: () => <button type="button">Try again</button> }));

import InvestorsPage from '@/app/investors/page';

afterEach(cleanup);

describe('/investors read failure', () => {
  it('shows Data unavailable with Try again and no roster', async () => {
    read.mockResolvedValue({ investors: [], failed: true });
    render(await InvestorsPage());
    expect(screen.getByText('Data unavailable')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText('the roster')).toBeNull();
  });

  it('says it in the render\'s words: the filings were not read, and nothing stands in for them', async () => {
    read.mockResolvedValue({ investors: [], failed: true });
    render(await InvestorsPage());
    const notice = screen.getByRole('region', { name: 'Data unavailable' });
    expect(notice.textContent!.replace(/\s+/g, ' ')).toContain('Lyra could not read the 13F filings. Nothing is shown in its place.');
  });

  it('shows the roster when the read worked', async () => {
    read.mockResolvedValue({ investors: [], failed: false });
    render(await InvestorsPage());
    expect(screen.getByText('the roster')).toBeTruthy();
    expect(screen.queryByText('Data unavailable')).toBeNull();
  });
});
