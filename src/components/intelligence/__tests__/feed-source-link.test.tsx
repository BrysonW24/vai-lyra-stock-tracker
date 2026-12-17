// @vitest-environment jsdom
/** Row 525: a live news row links to the article it came from; a sample row links nowhere. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

import { IntelligenceFeed } from '@/components/intelligence/IntelligenceFeed';
import type { IntelligenceItem } from '@/lib/intelligence';

afterEach(cleanup);
const item = (over: Partial<IntelligenceItem>): IntelligenceItem => ({
  id: 'a', tickers: ['NVDA'], sourceType: 'news', sourceName: 'Reuters', sourceDomain: 'reuters.com', category: 'Earnings' as never,
  headline: 'Chip maker beats', summary: 's', publishedAt: '2026-12-09T10:00:00Z', sentiment: 'positive', relevance: 'high', hypeImpact: 'steady', ...over,
}) as IntelligenceItem;

describe('news rows carry their source', () => {
  it('a live row with a stored address links to it in a new tab', () => {
    const { container } = render(<IntelligenceFeed feed={[item({ sourceUrl: 'https://www.reuters.com/a', sourceReadAt: '2026-12-10T01:00:00Z' })]} hypeMap={{}} source="live" />);
    fireEvent.click(screen.getByRole('button', { name: /Chip maker beats/ }));
    const a = container.querySelector('a[data-source-link="link"]')!;
    expect(a.getAttribute('href')).toBe('https://www.reuters.com/a');
    expect(a.getAttribute('target')).toBe('_blank');
  });
  it('a live row with no stored address says so and links nothing', () => {
    const { container } = render(<IntelligenceFeed feed={[item({})]} hypeMap={{}} source="live" />);
    fireEvent.click(screen.getByRole('button', { name: /Chip maker beats/ }));
    expect(container.querySelector('a[data-source-link]')).toBeNull();
    expect(container.textContent).toContain('no link stored');
  });
  it('a sample row shows no source link at all', () => {
    const { container } = render(<IntelligenceFeed feed={[item({ sourceUrl: 'https://example.com' })]} hypeMap={{}} source="sample" />);
    expect(container.querySelector('[data-source-link]')).toBeNull();
  });
});

it('filters the live feed by account, opens coverage from the attention list and keeps samples impersonal', () => {
  const feed = [item({}), item({ id: 'b', tickers: ['AMD'], headline: 'Another foundry' })];
  const book = { mode: 'account' as const, symbols: ['AMD'] };
  const hypeMap = { NVDA: { ticker: 'NVDA', hypeScore: 72, recentCount: 4, trend: 'steady' as const } };
  const { rerender } = render(<IntelligenceFeed source="live" book={book} feed={feed} hypeMap={hypeMap} />);
  fireEvent.click(screen.getByRole('button', { name: 'Your names' }));
  expect(screen.getByText('Another foundry')).toBeTruthy();
  expect(screen.queryByText('Chip maker beats')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Most talked about' }));
  fireEvent.click(screen.getByRole('button', { name: /NVDA.*4 strong stories in 7 days/ }));
  expect(screen.getByText('Chip maker beats')).toBeTruthy();
  expect(screen.queryByText('Another foundry')).toBeNull();
  rerender(<IntelligenceFeed source="sample" book={book} feed={feed} hypeMap={hypeMap} />);
  expect(screen.queryByRole('button', { name: 'Your names' })).toBeNull();
});

it('groups stories by day, opens a story to its names and shows the first five with a Show all', () => {
  const tickers = ['NVDA', 'AMD', 'MSFT', 'AVGO', 'CRWD', 'NOW', 'SNOW'];
  const feed = [
    item({ id: 'd1', headline: 'Thursday story', tickers, publishedAt: '2026-12-11T10:00:00Z' }),
    item({ id: 'd2', headline: 'Wednesday story', publishedAt: '2026-12-10T10:00:00Z' }),
  ];
  render(<IntelligenceFeed feed={feed} hypeMap={{}} source="live" />);
  expect(screen.getByRole('heading', { name: 'Friday 11 Dec' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Thursday 10 Dec' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Thursday story/ }));
  expect(screen.getByRole('button', { name: 'Show only NVDA' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Show only SNOW' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Show all 7' }));
  expect(screen.getByRole('button', { name: 'Show only SNOW' })).toBeTruthy();
});

it('puts a story on the reader\'s own day: late UTC on the 10th is the 11th in Sydney', () => {
  const feed = [item({ id: 'z1', headline: 'Late story', publishedAt: '2026-12-10T22:30:00Z' })];
  const { unmount } = render(<IntelligenceFeed feed={feed} hypeMap={{}} source="live" zone="Australia/Sydney" />);
  expect(screen.getByRole('heading', { name: 'Friday 11 Dec' })).toBeTruthy();
  unmount();
  render(<IntelligenceFeed feed={feed} hypeMap={{}} source="live" zone="UTC" />);
  expect(screen.getByRole('heading', { name: 'Thursday 10 Dec' })).toBeTruthy();
});

it('lists today before older high-relevance stories and shows sentiment, relevance and category when opened', () => {
  const feed = [
    item({ id: 'old', headline: 'Old but important', publishedAt: '2026-12-08T10:00:00Z', relevance: 'high', sentiment: 'negative', category: 'Earnings' }),
    item({ id: 'new', headline: 'Fresh and middling', publishedAt: '2026-12-11T10:00:00Z', relevance: 'medium', sentiment: 'positive', category: 'Product launch' }),
  ];
  render(<IntelligenceFeed feed={feed} hypeMap={{}} source="live" zone="UTC" />);
  const names = screen.getAllByRole('heading').map((h) => h.textContent);
  expect(names.indexOf('Friday 11 Dec')).toBeLessThan(names.indexOf('Tuesday 8 Dec'));
  fireEvent.click(screen.getByRole('button', { name: /Fresh and middling/ }));
  expect(screen.getByText('Sentiment: positive · Relevance: medium · Category: Product launch')).toBeTruthy();
});

it('opens on the newest stories and shows the rest a page at a time', () => {
  const feed = Array.from({ length: 45 }, (_, i) => item({ id: `s${i}`, headline: `Story number ${i}`, publishedAt: `2026-12-09T${String(10 + (i % 10)).padStart(2, '0')}:00:00Z` }));
  render(<IntelligenceFeed feed={feed} hypeMap={{}} source="sample" />);
  expect(screen.getAllByText(/^Story number/)).toHaveLength(20);
  fireEvent.click(screen.getByRole('button', { name: /Show older/ }));
  expect(screen.getAllByText(/^Story number/)).toHaveLength(40);
  fireEvent.click(screen.getByRole('button', { name: /Show older/ }));
  expect(screen.getAllByText(/^Story number/)).toHaveLength(45);
  expect(screen.queryByRole('button', { name: /more/ })).toBeNull();
});

it('goes back to the newest 20 when the reader switches between All and Most talked about', () => {
  const feed = Array.from({ length: 45 }, (_, i) => item({ id: `t${i}`, headline: `Story number ${i}` }));
  render(<IntelligenceFeed feed={feed} hypeMap={{}} source="sample" />);
  fireEvent.click(screen.getByRole('button', { name: /Show older/ }));
  expect(screen.getAllByText(/^Story number/)).toHaveLength(40);
  fireEvent.click(screen.getByRole('button', { name: 'Most talked about' }));
  fireEvent.click(screen.getByRole('button', { name: 'All' }));
  expect(screen.getAllByText(/^Story number/)).toHaveLength(20);
});
