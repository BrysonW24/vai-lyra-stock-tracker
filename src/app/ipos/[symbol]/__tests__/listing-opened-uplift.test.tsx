// @vitest-environment jsdom
/** An opened listing reads as the mockup draws it: the return since listing, the listing's rows, one way on. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getIpos } from '@/lib/ipos';

const lookup = vi.fn();
vi.mock('@/lib/ipos-live', () => ({ getIpoBySymbolLive: () => lookup() }));
const signals: { symbol: string; close: number; lastUpdated: string }[] = [];
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ signals }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('not found'); }, useRouter: () => ({ push: vi.fn() }), usePathname: () => '/ipos/X' }));

import IpoDetailPage from '@/app/ipos/[symbol]/page';

afterEach(cleanup);

const open = async (patch: Record<string, unknown>, source: 'live' | 'sample' = 'live') => {
  const ipo = { ...getIpos()[0]!, ...patch };
  lookup.mockResolvedValue({ ipo, source });
  render(await IpoDetailPage({ params: Promise.resolve({ symbol: ipo.symbol }) }));
  return ipo;
};

describe('/ipos/[symbol]', () => {
  it('leads with the return since listing and lists the listing, with a way on to the ticker', async () => {
    const ipo = await open({ returnSinceIpoPct: 41, status: 'recent' });
    expect(screen.getByText('Since listing')).toBeTruthy();
    expect(screen.getAllByText('+41.0%').length).toBeGreaterThan(0);
    for (const row of ['Raised', 'Value at listing', 'Revenue growth', 'Profit', 'Exchange']) expect(screen.getAllByText(row).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: `Open ${ipo.symbol}` }).getAttribute('href')).toBe(`/tickers/${ipo.symbol}`);
  });

  it('has no empty lead figure: with no return the page does not say Since listing', async () => {
    await open({ returnSinceIpoPct: undefined });
    expect(screen.queryByText('Since listing')).toBeNull();
    expect(screen.queryByText('Not tracked yet')).toBeNull();
  });

  it('keeps the financials and the model scenario it had', async () => {
    await open({});
    expect(screen.getByText('Financials (TTM)')).toBeTruthy();
    expect(screen.getByText(/Model scenario/)).toBeTruthy();
  });

  it('says the figures are examples on a sample record', async () => {
    await open({}, 'sample');
    expect(document.body.textContent).toContain('Figures are examples');
  });

  const live = { status: 'recent', ipoDate: '2026-07-31', valuationUsdM: Number.NaN, proceedsUsdM: Number.NaN, sharesOfferedM: Number.NaN, offerPrice: Number.NaN, offerPriceHigh: undefined, currentPrice: undefined, firstDayClosePct: undefined, revenueGrowthPct: undefined, returnSinceIpoPct: undefined, netIncomeUsdM: undefined, profitable: null, exchange: '-' };

  it('leaves out every row it has no figure for, and leads with the listing when there is no return', async () => {
    await open({ ...live });
    expect(screen.queryByText('Since listing')).toBeNull();
    expect(screen.queryByText('The listing')).toBeNull();
    for (const row of ['Raised', 'Value at listing', 'Shares offered', 'Profit', 'Exchange', 'First-day close']) expect(screen.queryByText(row)).toBeNull();
    expect(document.body.textContent).not.toMatch(/-M\b|Not yet/);
  });

  it('does not call an unmeasured company not yet profitable', async () => {
    await open({ ...live });
    expect(screen.getByText('not tracked')).toBeTruthy();
    expect(screen.queryByText('Not yet')).toBeNull();
  });

  it('reads Expected, not Listed, for an upcoming listing, and writes the day out', async () => {
    await open({ ...live, status: 'upcoming', ipoDate: '2999-07-31' });
    expect(document.body.textContent).toContain('Expected 31 Jul 2999');
    expect(document.body.textContent).not.toContain('Listed 31 Jul 2999');
  });

  it('writes a listed day as 31 Jul 2026', async () => {
    await open({ ...live });
    expect(document.body.textContent).toContain('Listed 31 Jul 2026');
    expect(document.body.textContent).not.toContain('2026-07-31');
  });

  it('shows the close Lyra already holds for a scanned company, with its date, and no invented return', async () => {
    signals.push({ symbol: 'ZZZ', close: 12.5, lastUpdated: '2026-12-16T21:00:00Z' });
    await open({ ...live, symbol: 'ZZZ' });
    expect(screen.getByText('Last close, 16 Dec 2026')).toBeTruthy();
    expect(screen.queryByText('Since listing')).toBeNull();
    signals.length = 0;
  });
});
