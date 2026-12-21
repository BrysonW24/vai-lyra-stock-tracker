// @vitest-environment jsdom
/** The two counts say what each counts, a story row says where it is from, and its time is on the opened story. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

import { IntelligenceFeed } from '@/components/intelligence/IntelligenceFeed';
import { readWords, timeOf } from '@/components/intelligence/story-words';
import type { IntelligenceItem } from '@/lib/intelligence';

afterEach(cleanup);
const item = (over: Partial<IntelligenceItem>): IntelligenceItem => ({
  id: 'a', tickers: ['NVDA'], sourceType: 'news', sourceName: 'Reuters', sourceDomain: 'reuters.com', category: 'Earnings' as never,
  headline: 'Chip maker beats', summary: 's', publishedAt: '2026-12-09T22:30:00Z', sentiment: 'positive', relevance: 'high', hypeImpact: 'steady', ...over,
}) as IntelligenceItem;

describe('/intelligence counts and rows', () => {
  it('says what the story figure counts and what each name\'s count is, in the render\'s words', () => {
    const feed = [item({}), item({ id: 'b', headline: 'Another', tickers: [] })];
    const { container } = render(<IntelligenceFeed source="live" feed={feed} hypeMap={{ NVDA: { ticker: 'NVDA', recentCount: 531, computedAt: '2026-12-16T10:00:00Z' } }}
      names={{ NVDA: 'NVIDIA · Semiconductors' }} />);
    expect(screen.getByText('Stories in this read')).toBeTruthy();
    // One of the two is untagged here, so the note counts; a live read is always tagged and says it plainly.
    expect(screen.getByText('1 tagged to the names in them')).toBeTruthy();
    expect(screen.getByText('531')).toBeTruthy();
    expect(screen.getByText('stories, 7 days')).toBeTruthy();
    expect(screen.getByText('NVIDIA · Semiconductors')).toBeTruthy();
    expect(container.textContent).not.toMatch(/Relevant stories in the last news read|Stories loaded below|rising|cooling|hype/i);
  });

  it('says "Tagged to the names in them" when every story is tagged', () => {
    render(<IntelligenceFeed source="live" feed={[item({}), item({ id: 'b', headline: 'Another' })]} hypeMap={{}} />);
    expect(screen.getByText('Tagged to the names in them')).toBeTruthy();
  });

  it('a story row says its source and how many names, opens its own page, and leaves its time to that page', () => {
    const { container } = render(<IntelligenceFeed source="live" zone="Australia/Sydney" feed={[item({ tickers: ['NVDA', 'AMD'] })]} hypeMap={{}} />);
    const row = screen.getByRole('link', { name: /Chip maker beats/ });
    expect(row.getAttribute('href')).toBe('/intelligence/a');
    expect(row.textContent).toContain('Reuters · 2 names');
    expect(container.textContent).not.toMatch(/\d+:\d+am · Reuters/);
    // The opened story's time, in the reader's zone: 22:30 UTC is 9:30 the next morning in Sydney (summer time).
    expect(timeOf('2026-12-09T22:30:00Z', 'Australia/Sydney')).toBe('9:30am');
    expect(timeOf('not a time', 'Australia/Sydney')).toBe('');
  });

  it('names the news source and when it was read, in the reader\'s zone, as the render\'s source line', () => {
    const { container } = render(<IntelligenceFeed source="live" zone="Australia/Sydney" feed={[item({})]} hypeMap={{}} updatedAt="2026-12-11T22:22:00Z" />);
    expect(readWords('2026-12-11T22:22:00Z', 'Australia/Sydney')).toBe('12 Dec, 9:22am');
    // Plain characters only: no narrow no-break space (U+202F) or no-break space before am/pm.
    expect(container.textContent).toContain('News: Finnhub, read 12 Dec, 9:22am · Most talked about counts news, not quality · How it works');
  });
});

describe('names are ordered by story count, never a score', () => {
  it('lists the busiest name first, each a way to its stories', () => {
    const hypeMap = { AMD: { ticker: 'AMD', recentCount: 18 }, NVDA: { ticker: 'NVDA', recentCount: 531 }, TSM: { ticker: 'TSM', recentCount: 40 } };
    const { container } = render(<IntelligenceFeed source="live" feed={[item({})]} hypeMap={hypeMap} />);
    const order = Array.from(container.querySelectorAll('a[href^="/intelligence?name="]')).map((a) => a.getAttribute('href'));
    expect(order).toEqual(['/intelligence?name=NVDA', '/intelligence?name=TSM', '/intelligence?name=AMD']);
  });
});
