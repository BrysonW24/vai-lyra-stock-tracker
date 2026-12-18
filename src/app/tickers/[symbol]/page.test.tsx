// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import TickerPage from './page';

const mocks = vi.hoisted(() => ({ news: vi.fn(), refresh: vi.fn(), dashboard: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  redirect: (url: string) => { throw Object.assign(new Error('NEXT_REDIRECT'), { url }); },
}));
vi.mock('@/lib/intelligence-live', () => ({ getIntelligenceLive: mocks.news }));
vi.mock('@/lib/data', async () => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  mocks.dashboard.mockResolvedValue(demoDashboardData);
  return { getDashboardData: mocks.dashboard };
});
vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/twin/TwinCaptureBeacon', () => ({ TwinCaptureBeacon: () => null }));
vi.mock('@/components/YourBookOnName', () => ({ YourBookOnName: () => null }));
vi.mock('@/components/TickerDetail', async () => {
  const { TickerInsightsPanel } = await import('@/components/tickers/TickerInsightsPanel');
  type Props = React.ComponentProps<typeof TickerInsightsPanel>;
  return { TickerDetail: ({ signal, intel }: { signal: Props['signal']; intel: Omit<Props, 'signal'> }) =>
    <><h1>{signal.symbol}</h1><TickerInsightsPanel signal={signal} {...intel} /></> };
});

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it.each(['news'] as const)('keeps the ticker and other sections available when %s throws', async (failed) => {
  mocks.news.mockResolvedValue({ source: 'live', feed: [] });
  mocks[failed].mockRejectedValue(new Error('Controlled read rejection'));
  const { demoDashboardData } = await import('@/lib/demo-data');
  const symbol = demoDashboardData.signals[0]!.symbol;
  render(await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({}) }));
  expect(screen.getByRole('heading', { name: symbol })).toBeTruthy();
  expect(mocks.dashboard).toHaveBeenCalledExactlyOnceWith({ symbol, receive: expect.any(Function) });
  expect(screen.getByRole('alert').textContent).toContain('News unavailable');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(mocks.refresh).toHaveBeenCalled();
});

it('sends an old full-setup link to More about, with the chart open', async () => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  const symbol = demoDashboardData.signals[0]!.symbol;
  const sent = await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({ view: 'setup' }) }).catch((error: unknown) => error as { url?: string });
  expect((sent as { url?: string }).url).toBe(`/tickers/${symbol}/more?view=setup`);
  expect(mocks.dashboard).not.toHaveBeenCalled();
});
