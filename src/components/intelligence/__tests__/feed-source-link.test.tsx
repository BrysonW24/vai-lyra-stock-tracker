// @vitest-environment jsdom
/** Row 525: a live news row links to the article it came from; a sample row links nowhere. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

import { IntelligenceFeed } from '@/components/intelligence/IntelligenceFeed';
import type { IntelligenceItem } from '@/lib/intelligence';

afterEach(cleanup);
const item = (over: Partial<IntelligenceItem>): IntelligenceItem => ({
  id: 'a', tickers: ['NVDA'], sourceType: 'news', sourceName: 'Reuters', sourceDomain: 'reuters.com', category: 'earnings' as never,
  headline: 'Chip maker beats', summary: 's', publishedAt: '2026-12-09T10:00:00Z', sentiment: 'positive', relevance: 'high', hypeImpact: 'steady', ...over,
}) as IntelligenceItem;

describe('news rows carry their source', () => {
  it('a live row with a stored address links to it in a new tab', () => {
    const { container } = render(<IntelligenceFeed feed={[item({ sourceUrl: 'https://www.reuters.com/a', sourceReadAt: '2026-12-10T01:00:00Z' })]} hypeMap={{}} source="live" />);
    const a = container.querySelector('a[data-source-link="link"]')!;
    expect(a.getAttribute('href')).toBe('https://www.reuters.com/a');
    expect(a.getAttribute('target')).toBe('_blank');
  });
  it('a live row with no stored address says so and links nothing', () => {
    const { container } = render(<IntelligenceFeed feed={[item({})]} hypeMap={{}} source="live" />);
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
  fireEvent.click(screen.getByRole('button', { name: /NVDA.*4 recent/ }));
  expect(screen.getByText('Chip maker beats')).toBeTruthy();
  expect(screen.queryByText('Another foundry')).toBeNull();
  rerender(<IntelligenceFeed source="sample" book={book} feed={feed} hypeMap={hypeMap} />);
  expect(screen.queryByRole('button', { name: 'Your names' })).toBeNull();
});
