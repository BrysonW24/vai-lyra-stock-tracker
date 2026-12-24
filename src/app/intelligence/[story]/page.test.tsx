// @vitest-environment jsdom
/** explore-intelligence.html: a story opens on its own page, and a failed read shows one red notice and nothing stale. */
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IntelligenceItem } from '@/lib/intelligence';
import type { IntelligenceDataset } from '@/lib/intelligence-live';
import StoryPage, { metadata } from './page';
import FeedPage from '../page';

const mocks = vi.hoisted(() => ({ news: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock('@/lib/intelligence-live', () => ({ getIntelligenceLive: mocks.news }));
vi.mock('@/lib/local-day-server', () => ({ savedZone: async () => 'Australia/Sydney' }));
vi.mock('@/lib/data', async () => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  return { getDashboardData: async () => ({ ...demoDashboardData, tickers: [...demoDashboardData.tickers, { symbol: 'ZZZ', companyName: 'Zed Systems', category: 'software', sector: 'Technology', industry: 'Software', exchange: 'NASDAQ', isActive: true }] }) };
});
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));

const story = (over: Partial<IntelligenceItem> = {}): IntelligenceItem => ({
  id: 'live-reuters-chip-maker-beats', tickers: ['NVDA', 'ZZZ'], sourceType: 'news', sourceName: 'Reuters', sourceDomain: 'reuters.com', category: 'Earnings' as never,
  headline: 'Chip maker beats', summary: 'What the story says.', publishedAt: '2026-12-09T22:30:00Z', sentiment: 'positive', relevance: 'high', hypeImpact: 'steady',
  sourceUrl: 'https://www.reuters.com/a', sourceReadAt: '2026-12-11T22:22:00Z', ...over,
}) as IntelligenceItem;
const live = (feed: IntelligenceItem[]): IntelligenceDataset => ({ feed, hypeMap: {}, source: 'live', updatedAt: '2026-12-11T22:22:00Z' });
const open = async (id: string, names?: string, name?: string, from?: string) =>
  render(<>{await StoryPage({ params: Promise.resolve({ story: id }), searchParams: Promise.resolve({ ...(names ? { names } : {}), ...(name ? { name } : {}), ...(from ? { from } : {}) }) })}</>);
const fields = (form: HTMLFormElement | null) => [...new FormData(form ?? undefined).entries()];

beforeEach(() => mocks.news.mockResolvedValue(live([story()])));
afterEach(cleanup);

describe('/intelligence/<story>', () => {
  it('is the Story page: one heading the tab shares, its source, day and time, and a way back', async () => {
    const { container } = await open('live-reuters-chip-maker-beats');
    expect(metadata.title).toBe('Story');
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Story']);
    // 22:30 UTC on the 9th is 9:30am on Thursday the 10th in Sydney: the row's time, one tap deeper.
    expect(container.textContent).toContain('Reuters · Thursday 10 Dec, 9:30am');
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/intelligence');
    expect(screen.getByRole('link', { name: 'Read at Reuters' }).getAttribute('href')).toBe('https://www.reuters.com/a');
    expect(container.textContent).toContain('Read 12 Dec, 9:22am · How it works');
  });

  it('names each company and group from the listed names, the live list over the catalogue', async () => {
    await open('live-reuters-chip-maker-beats');
    const names = within(screen.getByRole('region', { name: 'Names in this story' }));
    expect(names.getByRole('link', { name: /ZZZ.*Zed Systems · Software/ }).getAttribute('href')).toBe('/intelligence?name=ZZZ');
    expect(names.getByRole('link', { name: /NVDA.*·/ })).toBeTruthy();
  });

  it('lists every name after Show all', async () => {
    mocks.news.mockResolvedValue(live([story({ tickers: ['AMD', 'AVGO', 'CRWD', 'MSFT', 'NVDA', 'ZZZ'] })]));
    await open('live-reuters-chip-maker-beats');
    expect(screen.getByRole('link', { name: 'Show all 6' }).getAttribute('href')).toBe('/intelligence/live-reuters-chip-maker-beats?names=all');
    cleanup();
    await open('live-reuters-chip-maker-beats', 'all');
    expect(screen.getByRole('link', { name: /ZZZ/ })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Show all/ })).toBeNull();
  });

  it('says so when the story has left the read, rather than showing nothing', async () => {
    const { container } = await open('live-reuters-an-old-story');
    expect(screen.getByText('This story is not in the latest read.')).toBeTruthy();
    expect(container.textContent).toContain('Not in the latest read');
  });

  it('a failed read shows one red notice and a way to try again, nothing stale', async () => {
    mocks.news.mockResolvedValue({ feed: [], hypeMap: {}, source: 'unavailable', updatedAt: null });
    const { container } = await open('live-reuters-chip-maker-beats');
    expect(screen.getByText('This page did not load.')).toBeTruthy();
    expect(container.querySelector('form')?.getAttribute('action')).toBe('/intelligence/live-reuters-chip-maker-beats');
    expect(screen.queryByText('Chip maker beats')).toBeNull();
  });
});

describe('/intelligence/<story> opened from one name\'s stories', () => {
  const six = ['NVDA', 'ZZZ', 'AMD', 'AVGO', 'TSM', 'MU'];

  it('goes back to that name, and Show all keeps it', async () => {
    mocks.news.mockResolvedValue(live([story({ tickers: six })]));
    await open('live-reuters-chip-maker-beats', undefined, 'nvda');
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/intelligence?name=NVDA');
    expect(screen.getByRole('link', { name: 'Show all 6' }).getAttribute('href')).toBe('/intelligence/live-reuters-chip-maker-beats?name=NVDA&names=all');
  });

  it('Try again keeps the name and Show all, which a get form would otherwise drop', async () => {
    mocks.news.mockResolvedValue({ feed: [], hypeMap: {}, source: 'unavailable', updatedAt: null });
    const { container } = await open('live-reuters-chip-maker-beats', 'all', 'NVDA');
    const form = container.querySelector('form');
    expect(form?.getAttribute('action')).toBe('/intelligence/live-reuters-chip-maker-beats');
    expect(fields(form)).toEqual([['name', 'NVDA'], ['names', 'all']]);
  });

  it('a name that is not a ticker is no name: the arrow goes to the whole feed', async () => {
    await open('live-reuters-chip-maker-beats', undefined, '<b>');
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/intelligence');
  });
});

describe('/intelligence/<story> opened from the ticker page', () => {
  it('goes back to that name\'s page, and Show all keeps the way back', async () => {
    mocks.news.mockResolvedValue(live([story({ tickers: ['NVDA', 'ZZZ', 'AMD', 'AVGO', 'TSM', 'MU'] })]));
    await open('live-reuters-chip-maker-beats', undefined, 'NVDA', 'ticker');
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/tickers/NVDA');
    expect(screen.getByRole('link', { name: 'Show all 6' }).getAttribute('href')).toBe('/intelligence/live-reuters-chip-maker-beats?name=NVDA&from=ticker&names=all');
  });

  it('keeps the way back when the story has left the read, and through Try again', async () => {
    await open('live-reuters-an-old-story', undefined, 'BHP.AX', 'ticker');
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/tickers/BHP.AX');
    cleanup();
    mocks.news.mockResolvedValue({ feed: [], hypeMap: {}, source: 'unavailable', updatedAt: null });
    const { container } = await open('live-reuters-chip-maker-beats', undefined, 'NVDA', 'ticker');
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/tickers/NVDA');
    expect(fields(container.querySelector('form'))).toEqual([['name', 'NVDA'], ['from', 'ticker']]);
  });

  it('without a real name, or with any other word, the arrow stays in the feed', async () => {
    await open('live-reuters-chip-maker-beats', undefined, '<b>', 'ticker');
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/intelligence');
    cleanup();
    await open('live-reuters-chip-maker-beats', undefined, 'NVDA', 'https://example.com');
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/intelligence?name=NVDA');
  });
});

describe('/intelligence', () => {
  it('a failed read says Could not load under the name, with one red notice and Try again', async () => {
    mocks.news.mockResolvedValue({ feed: [], hypeMap: {}, source: 'unavailable', updatedAt: null });
    const { container } = render(<>{await FeedPage({})}</>);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['News that matters']);
    expect(container.textContent).toContain('Could not load');
    expect(screen.getByText('This page did not load.')).toBeTruthy();
    expect(container.querySelector('form')?.getAttribute('action')).toBe('/intelligence');
    expect(fields(container.querySelector('form'))).toEqual([]);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('ends the failed frame on the render\'s last line and the way to How it works, and shows no story', async () => {
    mocks.news.mockResolvedValue({ feed: [], hypeMap: {}, source: 'unavailable', updatedAt: null });
    const { container } = render(<>{await FeedPage({})}</>);
    const text = container.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('If a last good read is kept, it shows here with its time · How it works');
    expect(text.indexOf('Try again')).toBeLessThan(text.indexOf('If a last good read'));
    expect(screen.getByRole('link', { name: 'How it works' })).toBeTruthy();
    expect(text).not.toContain('Stories in this read');
    expect(text).not.toContain('Research, not advice');
  });

  it('Try again on one name\'s stories comes back to that name', async () => {
    mocks.news.mockResolvedValue({ feed: [], hypeMap: {}, source: 'unavailable', updatedAt: null });
    const { container } = render(<>{await FeedPage({ searchParams: Promise.resolve({ name: 'NVDA' }) })}</>);
    expect(container.querySelector('form')?.getAttribute('action')).toBe('/intelligence');
    expect(fields(container.querySelector('form'))).toEqual([['name', 'NVDA']]);
  });

  it('a live read lists the names talked about with their company and group', async () => {
    mocks.news.mockResolvedValue({ ...live([story()]), hypeMap: { ZZZ: { ticker: 'ZZZ', recentCount: 12, computedAt: '2026-12-11T22:00:00Z' } } });
    const { container } = render(<>{await FeedPage({})}</>);
    expect(container.textContent).toContain('News on the names Lyra scans');
    expect(screen.getByRole('link', { name: /ZZZ.*Zed Systems · Software.*12.*stories, 7 days/ }).getAttribute('href')).toBe('/intelligence?name=ZZZ');
  });
});
