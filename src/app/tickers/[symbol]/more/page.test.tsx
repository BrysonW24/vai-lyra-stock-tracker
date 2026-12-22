// @vitest-environment jsdom
/**
 * More about a name, drawn to its render (mockups/ticker-more.html, approved by the founder 18 Dec 2026): rows
 * that name what they hold, the render's laptop columns, and no scan
 * coverage line. A closed insider row never waits on SEC EDGAR.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FundamentalsRead } from '@/lib/fundamentals-live';
import type { InsiderFilingsRead } from '@/lib/emerging-winner/insider-filings';
import MorePage from './page';

const mocks = vi.hoisted(() => ({ figures: vi.fn(), insider: vi.fn(), insiderKept: vi.fn(), quote: vi.fn(), retired: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => '/tickers/AMD/more' }));
vi.mock('@/lib/data', async () => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  return { getDashboardData: async () => ({ ...demoDashboardData, latestRun: { ...demoDashboardData.latestRun, coverage: { listed: 62, scored: 9, priceOnly: 0 } } }) };
});
vi.mock('@/lib/calendar-live', () => ({ getCalendarEventsLive: async () => ({ events: [], source: 'live', unavailable: false }) }));
vi.mock('@/lib/retired-symbols', () => ({ isRetired: mocks.retired }));
vi.mock('@/lib/market/quote', () => ({ lookupMarketQuote: mocks.quote }));
vi.mock('@/lib/fundamentals-live', () => ({ getTickerFundamentals: mocks.figures }));
vi.mock('@/lib/emerging-winner/insider-filings', () => ({ getInsiderFilings: mocks.insider, getInsiderFilingsKept: mocks.insiderKept }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/ScanCoverageLine', () => ({ ScanCoverageLine: () => <p>scan coverage line</p> }));
vi.mock('@/components/research/SaveButton', () => ({ SaveButton: () => <button type="button">Save for research</button> }));
vi.mock('@/components/TickerChartView', () => ({ TickerChartView: () => null }));
vi.mock('@/components/tickers/PriceAgainstOthers', () => ({ PriceAgainstOthers: () => <p>price against others</p> }));
vi.mock('@/components/tickers/CompanyHealth', () => ({ CompanyHealth: () => <p>company health</p> }));
vi.mock('@/components/tickers/ResearchSummary', () => ({ ResearchSummary: () => null }));
vi.mock('@/components/tickers/OutcomeHistoryPanel', () => ({ OutcomeHistoryPanel: () => null }));
vi.mock('@/components/tickers/TickerMonthPrice', () => ({ TickerMonthPrice: () => null }));

const OK_FIGURES: FundamentalsRead = {
  status: 'ok',
  fundamentals: {
    symbol: 'AMD', snapshotDate: '2026-12-11', marketCapBillions: 4450, revenueGrowthPct: null, grossMarginPct: null, operatingMarginPct: null,
    epsGrowthPct: null, pe: 52.31, forwardPe: null, priceToSales: null, evToEbitda: null, source: null,
  },
};
const TWO_SALES: InsiderFilingsRead = {
  status: 'available',
  predictedAt: '2026-12-12T02:00:00Z',
  origin: 'scan',
  filings: [{ filed: '2026-12-05', url: 'https://www.sec.gov/a', read_at: null, transactions: [
    { date: '2026-12-01', side: 'sell', shares: 100, price_usd: 120, value_usd: 12000 },
    { date: '2026-12-02', side: 'sell', shares: 50, price_usd: 121, value_usd: 6050 },
  ] }],
};

const open = async (searchParams: { open?: string } = {}, symbol = 'amd') =>
  render(await MorePage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve(searchParams) }));
const row = (id: string) => screen.getByTestId(`more-row-${id}`);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.figures.mockResolvedValue(OK_FIGURES);
  mocks.insiderKept.mockResolvedValue(TWO_SALES);
  mocks.insider.mockResolvedValue(TWO_SALES);
  mocks.quote.mockResolvedValue(null);
  mocks.retired.mockResolvedValue(false);
});
afterEach(cleanup);

describe('More about a name', () => {
  it('names what each company row holds while it is shut, and never asks SEC for a shut row', async () => {
    await open();
    expect(row('figures').textContent).toContain('Market cap $4.45T · P/E 52.3x');
    expect(row('insider').textContent).toContain('2 sales in the last 90 days');
    expect(mocks.figures).toHaveBeenCalledOnce();
    expect(mocks.insiderKept).toHaveBeenCalledWith('AMD');
    expect(mocks.insider).not.toHaveBeenCalled();
  });

  it('reads the trades in full once their row is open, and draws the figures panel from the same one read', async () => {
    await open({ open: 'insider,figures' });
    expect(mocks.insider).toHaveBeenCalledWith('AMD');
    expect(mocks.insiderKept).not.toHaveBeenCalled();
    expect(mocks.figures).toHaveBeenCalledOnce();
    expect(within(row('insider')).getByRole('heading', { name: 'Insider Form 4 trades' })).toBeTruthy();
    expect(within(row('figures')).getByTestId('ticker-fundamentals')).toBeTruthy();
    expect(within(row('figures')).getByText('company health')).toBeTruthy();
    expect(within(row('figures')).getByText('price against others')).toBeTruthy();
  });

  it('says more were not read when the scan cut its insider read short, shut and open', async () => {
    mocks.insiderKept.mockResolvedValue({ ...TWO_SALES, notRead: 3 });
    await open();
    expect(row('insider').textContent).toContain('2 sales in the last 90 days, more not read');
    cleanup();
    mocks.insider.mockResolvedValue({ ...TWO_SALES, notRead: 3 });
    await open({ open: 'insider' });
    expect(row('insider').textContent).toContain('3 more Form 4 filings in the window were not read.');
  });

  it('draws the head row: the name once, the company under it, and Back to the ticker page', async () => {
    await open();
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['More about AMD']);
    const who = within(screen.getByTestId('more-who'));
    expect(who.getByText('Advanced Micro Devices')).toBeTruthy();
    expect(who.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/tickers/AMD');
  });

  it('keeps the plain line when the trades are not known yet', async () => {
    mocks.insiderKept.mockResolvedValue(null);
    await open();
    expect(row('insider').textContent).toContain('Open-market trades in the last 90 days');
  });

  it('says a failed figures read failed, on its row and at the top, without the row being open', async () => {
    mocks.figures.mockResolvedValue({ status: 'unavailable' });
    await open();
    expect(row('figures').textContent).toContain('Did not load');
    expect(screen.getByText('One of these did not load.')).toBeTruthy();
  });

  it('runs in the render\'s phone order and places each piece in its laptop columns, with no scan coverage line', async () => {
    const { container } = await open();
    const html = container.innerHTML;
    const at = (needle: string) => html.indexOf(needle);
    const order = ['more-who', 'ticker-save-share', 'aria-label="Coming up"', 'aria-label="The company"', 'aria-label="History"', 'How it works'].map(at);
    expect(order.every((position) => position > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const cls = (testId: string) => screen.getByTestId(testId).className;
    expect(cls('more-screen')).toContain('lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]');
    expect(cls('more-who')).toContain('lg:col-start-1 lg:row-start-1');
    expect(cls('ticker-save-share')).toContain('lg:col-start-2 lg:row-start-1');
    expect(screen.getByRole('region', { name: 'History' }).className).toContain('lg:col-start-2 lg:row-start-2');
    expect(screen.getByRole('region', { name: 'Coming up' }).parentElement!.className).toContain('lg:col-start-1 lg:row-span-2 lg:row-start-2');
    expect(screen.queryByText('scan coverage line')).toBeNull();
  });
});

describe('More about a name Lyra does not score', () => {
  const card = () => within(screen.getByRole('region', { name: 'Names Lyra scores now' }));

  it('names the company, and draws the names Lyra scores now as chips with the full radar below', async () => {
    mocks.quote.mockResolvedValue({ valid: true, symbol: 'CBA.AX', name: 'Commonwealth Bank of Australia', price: 170, currency: 'AUD', source: 'Yahoo Finance' });
    await open({}, 'cba.ax');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('More about CBA.AX');
    expect(screen.getByText('Commonwealth Bank of Australia')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/tickers/CBA.AX');
    const chips = within(card().getByRole('list', { name: 'Names Lyra scores now' })).getAllByRole('link');
    expect(chips).toHaveLength(6);
    for (const chip of chips) expect(chip.getAttribute('href')).toBe(`/tickers/${chip.textContent}`);
    const radar = card().getByRole('link', { name: /See the full radar/ });
    expect(radar.getAttribute('href')).toBe('/radar');
    expect(radar.textContent).toContain('9 of the 62 names Lyra lists');
  });

  it('with no company name to give, or a name Lyra stopped covering, says why so little is here', async () => {
    await open({}, 'zzzq');
    expect(screen.getByText('Lyra does not score ZZZQ, so little is stored.')).toBeTruthy();
    cleanup();
    mocks.retired.mockResolvedValue(true);
    await open({}, 'zzzq');
    expect(screen.getByText('Lyra no longer covers ZZZQ, so nothing is stored to show.')).toBeTruthy();
    expect(mocks.quote).toHaveBeenCalledOnce();
  });
});
