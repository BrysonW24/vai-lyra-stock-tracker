// @vitest-environment jsdom
/**
 * Row 525: an opened live story links to the article it came from; a sample links nowhere. The feed's
 * names, days and pages, as explore-intelligence.html draws them.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const search = vi.hoisted(() => ({ current: new URLSearchParams() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => search.current }));

import { IntelligenceFeed } from '@/components/intelligence/IntelligenceFeed';
import { IntelligenceStory } from '@/components/intelligence/IntelligenceStory';
import type { IntelligenceItem } from '@/lib/intelligence';

afterEach(() => {
  cleanup();
  search.current = new URLSearchParams();
  vi.restoreAllMocks();
});
const item = (over: Partial<IntelligenceItem>): IntelligenceItem => ({
  id: 'a', tickers: ['NVDA'], sourceType: 'news', sourceName: 'Reuters', sourceDomain: 'reuters.com', category: 'Earnings' as never,
  headline: 'Chip maker beats', summary: 's', publishedAt: '2026-12-09T10:00:00Z', sentiment: 'positive', relevance: 'high', hypeImpact: 'steady', ...over,
}) as IntelligenceItem;

describe('an opened story carries its source', () => {
  it('a live story with a stored address opens it in a new tab from one primary button, with its read time below', () => {
    render(<IntelligenceStory item={item({ sourceUrl: 'https://www.reuters.com/a', sourceReadAt: '2026-12-10T01:00:00Z' })} source="live" names={{}} zone="UTC" />);
    const read = screen.getByRole('link', { name: 'Read at Reuters' });
    expect(read.getAttribute('href')).toBe('https://www.reuters.com/a');
    expect(read.getAttribute('target')).toBe('_blank');
    expect(document.body.textContent).toContain('Read 10 Dec, 1am · How it works');
  });
  it('a live story with no stored address says so and links nothing', () => {
    render(<IntelligenceStory item={item({})} source="live" names={{}} zone="UTC" updatedAt="2026-12-10T01:00:00Z" />);
    expect(screen.queryByRole('link', { name: /Read at/ })).toBeNull();
    expect(document.body.textContent).toContain('Read 10 Dec, 1am · No link stored for this story');
  });
  it('an address that is not a web address is never a link', () => {
    render(<IntelligenceStory item={item({ sourceUrl: 'javascript:alert(1)' })} source="live" names={{}} zone="UTC" />);
    expect(screen.queryByRole('link', { name: /Read at/ })).toBeNull();
    expect(document.body.textContent).toContain('No link stored for this story');
  });
  it('a sample story shows no source link at all', () => {
    render(<IntelligenceStory item={item({ sourceUrl: 'https://example.com' })} source="sample" names={{}} zone="UTC" />);
    expect(screen.queryByRole('link', { name: /Read at/ })).toBeNull();
    expect(document.body.textContent).toContain('Not real news.');
  });
});

it('shows the headline in full, how many names it is tagged to and its summary, with no tags of the worker\'s own', () => {
  render(<IntelligenceStory item={item({ headline: 'A long headline that the feed row cuts to two lines', summary: 'What the story says.', tickers: ['NVDA', 'AMD'] })}
    source="live" names={{ NVDA: 'NVIDIA · Semiconductors' }} zone="UTC" />);
  expect(screen.getByRole('heading', { level: 2, name: 'A long headline that the feed row cuts to two lines' })).toBeTruthy();
  expect(screen.getByText('Tagged to 2 names Lyra scans.')).toBeTruthy();
  expect(screen.getByText('What the story says.')).toBeTruthy();
  expect(screen.getByRole('link', { name: /NVDA.*NVIDIA · Semiconductors/ }).getAttribute('href')).toBe('/intelligence?name=NVDA');
  expect(document.body.textContent).not.toMatch(/Sentiment|Relevance:|Category:/);
});

it('lists the first four names, then Show all on its own address', () => {
  const tickers = ['NVDA', 'AMD', 'MSFT', 'AVGO', 'CRWD', 'NOW', 'SNOW'];
  const story = item({ id: 'd1', headline: 'Thursday story', tickers });
  const { unmount } = render(<IntelligenceStory item={story} source="live" names={{}} zone="UTC" />);
  expect(screen.getByRole('link', { name: /AVGO/ })).toBeTruthy();
  expect(screen.queryByRole('link', { name: /CRWD/ })).toBeNull();
  expect(screen.getByRole('link', { name: 'Show all 7' }).getAttribute('href')).toBe('/intelligence/d1?names=all');
  unmount();
  render(<IntelligenceStory item={story} source="live" names={{}} zone="UTC" allNames />);
  expect(screen.getByRole('link', { name: /SNOW/ })).toBeTruthy();
  expect(screen.queryByRole('link', { name: /Show all/ })).toBeNull();
  cleanup();
  // Opened from one name's stories: Show all keeps the name for the back arrow.
  render(<IntelligenceStory item={story} source="live" names={{}} zone="UTC" name="NVDA" />);
  expect(screen.getByRole('link', { name: 'Show all 7' }).getAttribute('href')).toBe('/intelligence/d1?name=NVDA&names=all');
});

it('filters the live feed by account and by one name, and keeps samples impersonal', () => {
  const feed = [item({}), item({ id: 'b', tickers: ['AMD'], headline: 'Another foundry' })];
  const book = { mode: 'account' as const, symbols: ['AMD'] };
  const hypeMap = { NVDA: { ticker: 'NVDA', recentCount: 4 } };
  const { rerender, unmount } = render(<IntelligenceFeed source="live" book={book} feed={feed} hypeMap={hypeMap} />);
  fireEvent.click(screen.getByRole('button', { name: 'Your names' }));
  expect(screen.getByText('Another foundry')).toBeTruthy();
  expect(screen.queryByText('Chip maker beats')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Most talked about' }));
  expect(screen.getByRole('link', { name: /NVDA.*4.*stories, 7 days/ }).getAttribute('href')).toBe('/intelligence?name=NVDA');
  rerender(<IntelligenceFeed source="sample" book={book} feed={feed} hypeMap={hypeMap} />);
  expect(screen.queryByRole('button', { name: 'Your names' })).toBeNull();
  unmount();

  // The address names NVDA: its stories only, under its own chip; All goes back to the whole feed.
  search.current = new URLSearchParams('name=nvda');
  const push = vi.spyOn(window.history, 'pushState').mockImplementation(() => undefined);
  render(<IntelligenceFeed source="live" book={book} feed={feed} hypeMap={hypeMap} />);
  expect(screen.getByRole('button', { name: 'NVDA' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByText('Chip maker beats')).toBeTruthy();
  expect(screen.queryByText('Another foundry')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'All' }));
  expect(push).toHaveBeenCalledWith(null, '', '/intelligence');
});

it('a story opened from one name\'s stories carries the name, so its back arrow returns there', () => {
  search.current = new URLSearchParams('name=nvda');
  render(<IntelligenceFeed source="live" feed={[item({ id: 'd1' }), item({ id: 'd2', tickers: ['AMD'], headline: 'Another foundry' })]} hypeMap={{}} />);
  expect(screen.getByRole('link', { name: /Chip maker beats/ }).getAttribute('href')).toBe('/intelligence/d1?name=NVDA');
});

it('an address with no real name shows the whole feed', () => {
  search.current = new URLSearchParams('name=<b>');
  render(<IntelligenceFeed source="live" feed={[item({}), item({ id: 'b', tickers: ['AMD'], headline: 'Another foundry' })]} hypeMap={{}} />);
  expect(screen.getByText('Chip maker beats')).toBeTruthy();
  expect(screen.getByText('Another foundry')).toBeTruthy();
});

it('groups stories by day, each row opening its own page', () => {
  const feed = [
    item({ id: 'd1', headline: 'Thursday story', tickers: ['NVDA', 'AMD'], publishedAt: '2026-12-11T10:00:00Z' }),
    item({ id: 'd2', headline: 'Wednesday story', publishedAt: '2026-12-10T10:00:00Z' }),
  ];
  render(<IntelligenceFeed feed={feed} hypeMap={{}} source="live" />);
  expect(screen.getByRole('heading', { name: 'Friday 11 Dec' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Thursday 10 Dec' })).toBeTruthy();
  expect(screen.getByRole('link', { name: /Thursday story/ }).getAttribute('href')).toBe('/intelligence/d1');
});

it('puts a story on the reader\'s own day: late UTC on the 10th is the 11th in Sydney', () => {
  const feed = [item({ id: 'z1', headline: 'Late story', publishedAt: '2026-12-10T22:30:00Z' })];
  const { unmount } = render(<IntelligenceFeed feed={feed} hypeMap={{}} source="live" zone="Australia/Sydney" />);
  expect(screen.getByRole('heading', { name: 'Friday 11 Dec' })).toBeTruthy();
  unmount();
  render(<IntelligenceFeed feed={feed} hypeMap={{}} source="live" zone="UTC" />);
  expect(screen.getByRole('heading', { name: 'Thursday 10 Dec' })).toBeTruthy();
});

it('lists today before older high-relevance stories', () => {
  const feed = [
    item({ id: 'old', headline: 'Old but important', publishedAt: '2026-12-08T10:00:00Z', relevance: 'high' }),
    item({ id: 'new', headline: 'Fresh and middling', publishedAt: '2026-12-11T10:00:00Z', relevance: 'medium' }),
  ];
  render(<IntelligenceFeed feed={feed} hypeMap={{}} source="live" zone="UTC" />);
  const names = screen.getAllByRole('heading').map((h) => h.textContent);
  expect(names.indexOf('Friday 11 Dec')).toBeLessThan(names.indexOf('Tuesday 8 Dec'));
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
