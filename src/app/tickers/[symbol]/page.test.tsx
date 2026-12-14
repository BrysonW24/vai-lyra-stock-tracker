// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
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
  return { TickerDetail: ({ signal, intel, chart, more }: { chart: React.ReactNode; more: React.ReactNode; signal: Props['signal']; intel: Omit<Props, 'signal'> }) =>
    <><h1>{signal.symbol}</h1>{chart}<TickerInsightsPanel signal={signal} {...intel} />{more}</> };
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
