// @vitest-environment jsdom
/**
 * The two Commodities pages as the server builds them: the list and one material, each with prices
 * read, with none on record, and with the price read failed (explore-commodities.html's third frame).
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => '/commodities',
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock('@/lib/data', () => ({ getDashboardData: vi.fn() }));
vi.mock('@/lib/world/commodity-prices', () => ({ readCommodityPrices: vi.fn() }));
vi.mock('@/lib/world/monthly-prices', () => ({ readMonthlyPrices: vi.fn() }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));

import CommoditiesPage from '@/app/commodities/page';
import CommodityPage from '@/app/commodities/[slug]/page';
import { getDashboardData } from '@/lib/data';
import { demoDashboardData } from '@/lib/demo-data';
import { companiesExposedTo } from '@/lib/value-chain';
import { readCommodityPrices, type CommodityPrices } from '@/lib/world/commodity-prices';
import { readMonthlyPrices, type MonthlyPrices } from '@/lib/world/monthly-prices';
import type { DashboardData, SignalRow } from '@/types/scanner';

afterEach(cleanup);

const FIGURE = /\$\s?\d|[+-]\d+(\.\d+)?%/;
/** What Production hands a visitor: mode supabase, an empty portfolio, stored scan rows that are not the sample. */
const stored = (symbol: string, over: Partial<SignalRow>): SignalRow => ({ ...demoDashboardData.signals[0]!, sample: undefined, symbol, companyName: `${symbol} Corp`, ...over });
const visitor = (signals: SignalRow[], over: Partial<DashboardData> = {}): DashboardData => ({ ...demoDashboardData, mode: 'supabase', portfolio: [], signals, ...over });
const serve = (data: DashboardData, prices: CommodityPrices, monthly: MonthlyPrices = { status: 'none' }) => {
  vi.mocked(readMonthlyPrices).mockResolvedValue(monthly);
  vi.mocked(getDashboardData).mockResolvedValue(data);
  vi.mocked(readCommodityPrices).mockResolvedValue(prices);
};
const GOLD = { price: 4545, dayPct: 1, session: '2026-12-23', per: 'troy ounce' };
const open = (slug: string) => CommodityPage({ params: Promise.resolve({ slug }) });

describe('/commodities', () => {
  it('leads the gold row with its recorded price and move', async () => {
    serve(visitor([]), { status: 'ok', prices: { Gold: GOLD } });
    render(await CommoditiesPage());
    expect(screen.getByText('The raw materials behind the build-out')).toBeTruthy();
    expect(screen.getByText('$4,545 +1.0%')).toBeTruthy();
  });

  it('shows the list with no figure when there is no database to read prices from', async () => {
    serve(visitor([]), { status: 'none' });
    const { container } = render(await CommoditiesPage());
    expect(screen.getByText('No prices yet.')).toBeTruthy();
    expect(screen.getByText('Copper')).toBeTruthy();
    expect(container.textContent).not.toMatch(FIGURE);
  });

  it('says the page did not load when the price read failed, and shows no material', async () => {
    serve(visitor([]), { status: 'failed' });
    render(await CommoditiesPage());
    expect(screen.getByText('Could not load')).toBeTruthy();
    expect(within(screen.getByRole('alert')).getByText('This page did not load.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText('Copper')).toBeNull();
  });
});

const URANIUM: MonthlyPrices = { status: 'ok', prices: { Uranium: { price: 73.2, monthPct: 0.43, month: '2026-11', per: 'pound' } } };

describe('a material with no future', () => {
  it('has its monthly average on the list and on its own page', async () => {
    serve(visitor([]), { status: 'ok', prices: { Gold: GOLD } }, URANIUM);
    render(await CommoditiesPage());
    expect(screen.getByText(/November average, per pound$/)).toBeTruthy();
    cleanup();
    render(await open('uranium'));
    expect(screen.getByText('Price per pound')).toBeTruthy();
    expect(screen.getByText('+0.4% on October')).toBeTruthy();
  });

  it('keeps its page when only the recorded closes did not load', async () => {
    serve(visitor([]), { status: 'failed' }, URANIUM);
    render(await open('uranium'));
    expect(screen.getByText('$73.20')).toBeTruthy();
    expect(screen.queryByText('Could not load')).toBeNull();
  });
});

describe('/commodities/[slug]', () => {
  const [first, second] = companiesExposedTo('Copper');

  it('opens copper with no price card, and lists the scanned companies on a link that uses it', async () => {
    serve(visitor([stored(first!.symbol, { close: 120, priceChange1d: 2, priceDay: '2026-12-23', priceFinal: false }), stored(second!.symbol, { close: 50, priceChange1d: Number.NaN, priceDay: '2026-12-22' }), stored('NOTEXPOSED', { close: 9 })]), {
      status: 'ok',
      prices: { Gold: GOLD },
    });
    render(await open('copper'));
    expect(screen.getByRole('heading', { name: 'Copper' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Back/ }).getAttribute('href')).toBe('/commodities');
    expect(screen.queryByText(/^Price per/)).toBeNull();
    const rows = within(screen.getByRole('region', { name: 'Scanned companies exposed' })).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain(first!.symbol);
    expect(rows[0]!.textContent).toContain('$120.00');
    // The move names its day, and the foot names whose prices these are.
    expect(rows[0]!.textContent).toContain('+2.0% today');
    expect(screen.getByText(/not from filings · Their prices: Yahoo Finance ·$/)).toBeTruthy();
    // The stored row with no day change shows its price, that price's day and no move.
    expect(rows[1]!.textContent).toContain('$50.00');
    expect(rows[1]!.textContent).toContain('Price from Tue 22 Dec');
    expect(rows[1]!.textContent).not.toMatch(/%/);
  });

  it('names no price source for example companies, whatever else the scan holds', async () => {
    serve(visitor([stored(first!.symbol, { close: 120, priceChange1d: 2, sample: true }), stored('NOTEXPOSED', { close: 10 })]), { status: 'none' });
    render(await open('copper'));
    expect(screen.getByText(/not from filings/).textContent).not.toMatch(/Yahoo/);
  });

  it('marks each sample price in a list that has both, and does not credit it', async () => {
    serve(visitor([stored(first!.symbol, { close: 120, priceChange1d: 2 }), stored(second!.symbol, { close: 50, priceChange1d: 1, sample: true })]), { status: 'none' });
    render(await open('copper'));
    const rows = within(screen.getByRole('region', { name: 'Scanned companies exposed' })).getAllByRole('listitem');
    const rowOf = (symbol: string) => rows.find((row) => row.textContent?.includes(symbol));
    expect(rowOf(first!.symbol)!.textContent).not.toContain('sample price');
    expect(rowOf(second!.symbol)!.textContent).toContain('sample price');
    expect(screen.getByText(/Their prices: Yahoo Finance, except where a row says sample price/)).toBeTruthy();
  });

  it('opens gold with its price, the unit and the day of the close, whatever the case of the address', async () => {
    serve(visitor([]), { status: 'ok', prices: { Gold: GOLD } });
    render(await open('Gold'));
    expect(screen.getByText('Price per troy ounce')).toBeTruthy();
    expect(screen.getByText('$4,545')).toBeTruthy();
    expect(screen.getByText('Yahoo Finance futures, US dollars · At the close Wed 23 Dec')).toBeTruthy();
    expect(screen.queryByText('Scanned companies exposed')).toBeNull();
  });

  it('says so when the scan could not be read, and when the price read failed', async () => {
    serve(visitor([], { unavailable: true }), { status: 'ok', prices: {} });
    render(await open('copper'));
    expect(screen.getByText('Scanned companies did not load.')).toBeTruthy();
    cleanup();
    serve(visitor([]), { status: 'failed' });
    render(await open('copper'));
    expect(within(screen.getByRole('alert')).getByText('This page did not load.')).toBeTruthy();
  });

  it('is not found for a material Lyra does not track', async () => {
    serve(visitor([]), { status: 'none' });
    await expect(open('unobtainium')).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
