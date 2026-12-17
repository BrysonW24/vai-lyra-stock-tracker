// @vitest-environment jsdom
/** An opened listing reads as the mockup draws it: the return since listing, the listing's rows, one way on. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getIpos } from '@/lib/ipos';
import { localDayIso } from '@/lib/local-day';

const lookup = vi.fn();
vi.mock('@/lib/ipos-live', () => ({ getIpoBySymbolLive: () => lookup() }));
type Held = { symbol: string; companyName: string; close: number; lastUpdated: string; priceDay?: string; priceFinal?: boolean };
const signals: Held[] = [];
const tickers: { symbol: string; exchange: string }[] = [];
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ signals, tickers }) }));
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
    expect(screen.getByText(/Price band/)).toBeTruthy();
  });

  it('says the figures are examples on a sample record', async () => {
    await open({}, 'sample');
    expect(document.body.textContent).toContain('Figures are examples');
  });

  const live = { status: 'recent', ipoDate: '2026-07-31', valuationUsdM: Number.NaN, proceedsUsdM: Number.NaN, sharesOfferedM: Number.NaN, offerPrice: Number.NaN, offerPriceHigh: undefined, currentPrice: undefined, firstDayClosePct: undefined, revenueGrowthPct: undefined, returnSinceIpoPct: undefined, netIncomeUsdM: undefined, profitable: null, exchange: '-', modelEstimate: undefined };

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

  // The most recent weekday before today in the exchange's own zone, so the stored close is never stale whenever
  // this runs. Counted in UTC it was two sessions old for an .AX name between midnight and 11am in Sydney.
  const lastWeekday = (symbol: string) => {
    const day = new Date(`${localDayIso(new Date(), symbol.endsWith('.AX') ? 'Australia/Sydney' : 'America/New_York')}T12:00:00Z`);
    do { day.setUTCDate(day.getUTCDate() - 1); } while ([0, 6].includes(day.getUTCDay()));
    return day.toISOString().slice(0, 10);
  };
  const close = (patch: Partial<Held> = {}): Held => {
    const symbol = patch.symbol ?? 'ZZZ';
    const day = lastWeekday(symbol);
    return { symbol, companyName: 'Zed Corp', close: 12.5, lastUpdated: `${day}T21:00:00Z`, priceDay: day, priceFinal: true, ...patch };
  };
  const reset = () => { signals.length = 0; tickers.length = 0; };

  it('shows the stored close with its own day and currency, and no invented return', async () => {
    signals.push(close()); tickers.push({ symbol: 'ZZZ', exchange: 'NASDAQ' });
    await open({ ...live, symbol: 'ZZZ', exchange: 'NASDAQ' });
    expect(screen.getByText(/^Last close, /)).toBeTruthy();
    expect(screen.getByText('US$12.50')).toBeTruthy();
    expect(screen.queryByText('Since listing')).toBeNull();
    reset();
  });

  it('leaves the close out until that session has closed', async () => {
    signals.push(close({ priceFinal: false })); tickers.push({ symbol: 'ZZZ', exchange: 'NASDAQ' });
    await open({ ...live, symbol: 'ZZZ', exchange: 'NASDAQ' });
    expect(screen.queryByText(/^Last close/)).toBeNull();
    reset();
  });

  it('leaves the close out when the ticker is another company (a reused ticker)', async () => {
    signals.push(close({ companyName: 'Other Holdings' })); tickers.push({ symbol: 'ZZZ', exchange: 'NYSE' });
    await open({ ...live, symbol: 'ZZZ', exchange: 'NASDAQ', companyName: 'Zed Corp' });
    expect(screen.queryByText(/^Last close/)).toBeNull();
    reset();
  });

  it('matches by company name when the exchange is not known, and quotes an .AX name in A$', async () => {
    signals.push(close({ symbol: 'ZZZ.AX' }));
    await open({ ...live, symbol: 'ZZZ.AX', exchange: '-', companyName: 'Zed Corp' });
    expect(screen.getByText('A$12.50')).toBeTruthy();
    reset();
  });

  it('uses the quote\'s own currency for a listing outside the US and ASX', async () => {
    signals.push({ ...close({ symbol: 'ZZZ.L' }), currency: 'GBP' } as Held);
    await open({ ...live, symbol: 'ZZZ.L', exchange: 'LSE', companyName: 'Zed Corp' });
    expect(screen.getByText('GBP 12.50')).toBeTruthy();
    expect(document.body.textContent).not.toContain('US$12.50');
    reset();
  });

  it('leaves the close out when the exchange is unknown and the quote names no currency', async () => {
    signals.push(close({ symbol: 'ZZZ.TO' })); 
    await open({ ...live, symbol: 'ZZZ.TO', exchange: 'TSX', companyName: 'Zed Corp' });
    expect(screen.queryByText(/^Last close/)).toBeNull();
    reset();
    signals.push(close()); tickers.push({ symbol: 'ZZZ', exchange: 'XYZ' });
    await open({ ...live, symbol: 'ZZZ', exchange: 'XYZ', companyName: 'Zed Corp' });
    expect(screen.queryByText(/^Last close/)).toBeNull();
    reset();
  });

  it('shows the status the calendar gives, not the stored one', async () => {
    await open({ ...live, status: 'upcoming', ipoDate: '2020-01-02' });
    // A past date alone is not a listing: it reads "Not confirmed", never "recent" or "Listed".
    expect(screen.getAllByText('Not confirmed').length).toBeGreaterThan(0);
    expect(screen.queryByText('recent')).toBeNull();
    expect(screen.queryByText('upcoming')).toBeNull();
  });
});
