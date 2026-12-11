// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DashboardPriceHistory } from '@/lib/live-signals';
import TickerPage from './page';

const mocks = vi.hoisted(() => ({ news: vi.fn(), calendar: vi.fn(), refresh: vi.fn(), dashboard: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock('@/lib/intelligence-live', () => ({ getIntelligenceLive: mocks.news }));
vi.mock('@/lib/calendar-live', () => ({ getCalendarEventsLive: mocks.calendar }));
vi.mock('@/lib/data', async () => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  mocks.dashboard.mockResolvedValue(demoDashboardData);
  return { getDashboardData: mocks.dashboard };
});
vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));
vi.mock('@/lib/emerging-winner/insider-filings', () => ({ getInsiderFilings: async () => ({ status: 'unavailable' }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/tickers/TickerFundamentals', () => ({ TickerFundamentals: () => <p>Company figures</p> }));
vi.mock('@/components/tickers/ResearchSummary', () => ({ ResearchSummary: () => null }));
vi.mock('@/components/twin/TwinCaptureBeacon', () => ({ TwinCaptureBeacon: () => null }));
vi.mock('@/components/YourBookOnName', () => ({ YourBookOnName: () => null }));
vi.mock('@/components/TickerChartView', () => ({ TickerChartView: () => null }));
vi.mock('@/components/TickerDetail', async () => {
  const { TickerInsightsPanel } = await import('@/components/tickers/TickerInsightsPanel');
  type Props = React.ComponentProps<typeof TickerInsightsPanel>;
  return { TickerDetail: ({ signal, intel, chart }: { chart: React.ReactNode; signal: Props['signal']; intel: Omit<Props, 'signal'> }) =>
    <><h1>{signal.symbol}</h1>{chart}<TickerInsightsPanel signal={signal} {...intel} /></> };
});

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it.each(['news', 'calendar'] as const)('keeps the ticker and other sections available when %s throws', async (failed) => {
  mocks.news.mockResolvedValue({ source: 'live', feed: [] });
  mocks.calendar.mockResolvedValue({ source: 'live', events: [] });
  mocks[failed].mockRejectedValue(new Error('Controlled read rejection'));
  const { demoDashboardData } = await import('@/lib/demo-data');
  const symbol = demoDashboardData.signals[0]!.symbol;
  render(await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({}) }));
  expect(screen.getByRole('heading', { name: symbol })).toBeTruthy();
  expect(mocks.dashboard).toHaveBeenCalledExactlyOnceWith({ symbol, receive: expect.any(Function) });
  expect(screen.getByText('Daily price history is unavailable here.')).toBeTruthy();
  expect(screen.getByText('Company figures')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain(failed === 'news' ? 'News unavailable' : 'Earnings calendar did not load');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(mocks.refresh).toHaveBeenCalled();
});

it.each(['news', 'calendar'] as const)('shows dated prices and the retry when %s throws', async (failed) => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  const symbol = demoDashboardData.signals[0]!.symbol;
  mocks.news.mockResolvedValue({ source: 'live', feed: [] });
  mocks.calendar.mockResolvedValue({ source: 'live', events: [] });
  mocks[failed].mockRejectedValue(new Error('Controlled read rejection'));
  mocks.dashboard.mockImplementationOnce(async ({ receive }: DashboardPriceHistory) => {
    receive({
      currency: 'USD',
      points: [{ date: '2026-11-13', value: 101 }, { date: '2026-12-11', value: 108 }],
    });
    return demoDashboardData;
  });

  render(await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({}) }));

  expect(mocks.dashboard).toHaveBeenCalledExactlyOnceWith({ symbol, receive: expect.any(Function) });
  const history = within(screen.getByRole('region', { name: 'One month of daily prices' }));
  expect(history.getByText(/Yahoo Finance/)).toBeTruthy();
  fireEvent.click(history.getByText('Show as table'));
  const table = within(history.getByRole('table'));
  expect(table.getByRole('columnheader', { name: 'Price (USD)' })).toBeTruthy();
  expect(table.getByRole('row', { name: '2026-11-13 $101.00' })).toBeTruthy();
  expect(table.getByRole('row', { name: '2026-12-11 $108.00' })).toBeTruthy();

  const alert = screen.getByRole('alert');
  expect(alert.textContent).toContain(failed === 'news' ? 'News unavailable' : 'Earnings calendar did not load');
  fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
  expect(mocks.refresh).toHaveBeenCalledTimes(1);
});
