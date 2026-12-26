// @vitest-environment jsdom
/** The pages of a stock outside the scan: scored once a day, not scored, or not known because the read failed. */
import type { ReactNode } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { DailyScore } from '@/lib/daily-scores';
import MorePage from '../more/page';
import TickerPage from '../page';

const mocks = vi.hoisted(() => ({ scores: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams(), redirect: () => {} }));
vi.mock('@/lib/data', async () => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  return { getDashboardData: async () => ({ ...demoDashboardData, mode: 'supabase' }) };
});
vi.mock('@/lib/daily-scores', async (original) => ({ ...(await original<object>()), readDailyScores: mocks.scores }));
vi.mock('@/lib/market/quote', async (original) => ({ ...(await original<object>()), lookupMarketQuote: async () => null }));
vi.mock('@/lib/intelligence-live', () => ({ getIntelligenceLive: async () => null }));
vi.mock('@/lib/calendar-live', async (original) => ({ ...(await original<object>()), getCalendarEventsLive: async () => null }));
vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => children }));

const row: DailyScore = { symbol: 'ZZZQ', companyName: 'Example Works', score: 62, status: 'watchlist_setup', day: '2026-12-24' };
const props = { params: Promise.resolve({ symbol: 'zzzq' }), searchParams: Promise.resolve({}) };
const score = async (read: DailyScore[] | null) => {
  mocks.scores.mockResolvedValue(read);
  return render(await TickerPage(props)).getByTestId('ticker-score').textContent;
};

afterEach(cleanup);

it('shows the once-a-day score of a company that has one', async () => {
  expect(await score([row])).toMatch(/62.*Read once a day/);
});

it('says there is no score only when the read worked', async () => {
  expect(await score([{ ...row, symbol: 'YYYQ' }])).toContain('Lyra has no score');
  cleanup();
  const unread = await score(null);
  expect(unread).toContain('could not be read just now');
  expect(unread).not.toContain('no score');
});

it('names the company on More about when no price source gave its name', async () => {
  mocks.scores.mockResolvedValue([row]);
  const { container } = render(await MorePage(props));
  expect(container.textContent).toContain('Example Works');
  expect(container.textContent).not.toContain('does not score');
});
