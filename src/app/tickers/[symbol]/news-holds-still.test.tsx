// @vitest-environment jsdom
/**
 * News this week never moves the stock page: the page reads the count before it draws, so the card arrives whole or
 * not at all, with no waiting shape that is a different height. Only the week's list waits, inside its closed row.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { isValidElement, type ReactElement } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import TickerPage from './page';
import { NewsAgainstUsualCard } from '@/components/tickers/NewsAgainstUsual';

const mocks = vi.hoisted(() => ({ dashboard: vi.fn(), detail: vi.fn(), days: vi.fn(), stories: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), redirect: () => undefined }));
vi.mock('@/lib/intelligence-live', () => ({ getIntelligenceLive: async () => ({ source: 'live', feed: [] }) }));
vi.mock('@/lib/data', () => ({ getDashboardData: mocks.dashboard }));
vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/twin/TwinCaptureBeacon', () => ({ TwinCaptureBeacon: () => null }));
vi.mock('@/components/YourBookOnName', () => ({ YourBookOnName: () => null }));
vi.mock('@/components/TickerDetail', () => ({ TickerDetail: (props: object) => { mocks.detail(props); return null; } }));
vi.mock('@/lib/news/read-against-usual', () => ({ readCompanyDays: mocks.days, readWeekStories: mocks.stories }));

const FEEDS = ['all', 'rss-cisa-advisories', 'rss-eia-today-in-energy', 'rss-nasa-news-releases', 'rss-robohub'];
const TODAY = '2026-12-24';
const back = (days: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
/** Every feed read on each of the last 13 weeks' days, with NVDA named twice on the newest. */
const counted = { today: TODAY, rows: Array.from({ length: 91 }, (_, ago) => FEEDS.map((source) => ({ day: back(ago), source, lists: 'c1-a', companies: ago === 0 && source !== FEEDS[2] ? { NVDA: 2 } : {} }))).flat() };

async function open(symbol: string, sample = false): Promise<unknown> {
  const { demoDashboardData } = await import('@/lib/demo-data');
  const signal = { ...demoDashboardData.signals.find((each) => each.symbol === symbol)!, sample };
  mocks.dashboard.mockResolvedValueOnce({ ...demoDashboardData, mode: 'supabase', signals: [signal], portfolio: [], watchlist: [] });
  render(await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({}) }));
  return mocks.detail.mock.calls.at(-1)?.[0].newsUsual;
}

beforeEach(() => void vi.resetAllMocks());
afterEach(cleanup);

it('holds no place where nothing is counted: no card and no waiting shape, so nothing below can drop', async () => {
  mocks.days.mockResolvedValue('none');
  expect(await open('NVDA')).toBeNull();
  // A sample row is not a real name's read: the count is not even asked for.
  mocks.days.mockClear();
  expect(await open('NVDA', true)).toBeUndefined();
  expect(mocks.days).not.toHaveBeenCalled();
});

it('hands a counted name its finished card before the page is drawn, and leaves only the list of stories to wait', async () => {
  mocks.days.mockResolvedValue(counted);
  // The list is never answered here: the card must not need it.
  mocks.stories.mockReturnValue(new Promise(() => undefined));
  const handed = (await open('NVDA')) as ReactElement<{ read: { count: number; weeksCounted: number }; list: ReactElement<{ fallback: ReactElement }> }>;
  expect(isValidElement(handed) && handed.type).toBe(NewsAgainstUsualCard);
  expect(handed.props.read).toMatchObject({ count: 2, weeksCounted: 12 });
  expect(mocks.stories).not.toHaveBeenCalled();

  // Drawn with the list still waiting and then with it read, everything outside the closed row is the same.
  const outside = (list: ReactElement) => {
    const { container, unmount } = render(<NewsAgainstUsualCard symbol="NVDA" read={handed.props.read as never} list={list} />);
    const row = container.querySelector('details')!;
    expect(row.open).toBe(false);
    expect(row.querySelector('summary')!.nextElementSibling).not.toBeNull();
    for (const inside of [...row.children].filter((child) => child.tagName !== 'SUMMARY')) inside.remove();
    const html = container.innerHTML;
    unmount();
    return html;
  };
  expect(outside(handed.props.list.props.fallback)).toBe(outside(<ul><li>A made-up headline</li><li>Another</li></ul>));
  expect(screen.queryByText('Listing the stories')).toBeNull();
});
