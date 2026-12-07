// @vitest-environment jsdom
/** Example figures must not read as live ones, and a missing ratio must not read as a number. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FundamentalsReport } from '@/lib/fundamentals';

const getFundamentalsLive = vi.fn();
vi.mock('@/lib/fundamentals-live', () => ({ getFundamentalsLive: () => getFundamentalsLive() }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));

import FundamentalsPage from '@/app/fundamentals/page';
import { FundamentalsView } from '@/components/fundamentals/FundamentalsView';

afterEach(cleanup);

const report = (symbol: string, over: Partial<FundamentalsReport>): FundamentalsReport => ({
  symbol,
  companyName: `${symbol} Inc`,
  sector: 'Technology',
  industry: 'Software',
  netIncome: 150,
  ebitda: 250,
  evToRevenue: 4,
  marketCap: 100,
  revenue: 1000,
  revenueGrowthYoY: 10,
  grossMargin: 50,
  operatingMargin: 20,
  freeCashFlow: 200,
  cash: 300,
  debt: 100,
  enterpriseValue: 110,
  pe: 25,
  forwardPe: 22,
  priceToSales: 5,
  evToEbitda: 15,
  epsGrowth: 12,
  qualityScore: 60,
  valuationRead: 'fair',
  ...over,
});

const reports = [report('LOW', { qualityScore: 55 }), report('HIGH', { qualityScore: 91, pe: -4 })];
const rows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);

describe('FundamentalsView', () => {
  it('calls example figures an illustrative sample', () => {
    render(<FundamentalsView reports={reports} />);
    expect(screen.getByRole('note').textContent).toMatch(/Illustrative sample.*not live market data/);
  });

  it('calls synced figures live and drops the sample note', () => {
    render(<FundamentalsView reports={reports} source="live" updatedAt={new Date().toISOString()} />);
    expect(screen.getByText(/company financials as last synced/)).toBeTruthy();
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('ranks by quality first, flips on a second tap, and shows a negative P/E as missing', () => {
    render(<FundamentalsView reports={reports} />);
    expect(rows()[0].textContent).toContain('HIGH');
    expect(within(rows()[0]).getAllByRole('cell')[6].textContent).toBe('-');

    fireEvent.click(screen.getByRole('columnheader', { name: 'Quality' }));
    expect(rows()[0].textContent).toContain('LOW');
  });
});

describe('/fundamentals page', () => {
  it('says the data is unavailable when the read failed', async () => {
    getFundamentalsLive.mockResolvedValue({ reports: [], unavailable: true });
    render(await FundamentalsPage());
    expect(screen.getByText('Data unavailable')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('draws no table when nothing has synced yet', async () => {
    getFundamentalsLive.mockResolvedValue({ reports: [] });
    render(await FundamentalsPage());
    expect(screen.getByRole('heading', { name: 'No company fundamentals yet' })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
