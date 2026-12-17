// @vitest-environment jsdom
/** An opened listing reads as the mockup draws it: the return since listing, the listing's rows, one way on. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getIpos } from '@/lib/ipos';

const lookup = vi.fn();
vi.mock('@/lib/ipos-live', () => ({ getIpoBySymbolLive: () => lookup() }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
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
    const ipo = await open({ returnSinceIpoPct: 41 });
    expect(screen.getByText('Since listing')).toBeTruthy();
    expect(screen.getAllByText('+41.0%').length).toBeGreaterThan(0);
    for (const row of ['Raised', 'Value at listing', 'Revenue growth', 'Profit', 'Exchange']) expect(screen.getAllByText(row).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: `Open ${ipo.symbol}` }).getAttribute('href')).toBe(`/tickers/${ipo.symbol}`);
  });

  it('says the return is not tracked rather than showing a dash or a zero', async () => {
    await open({ returnSinceIpoPct: undefined });
    expect(screen.getByText('Not tracked yet')).toBeTruthy();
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
});
