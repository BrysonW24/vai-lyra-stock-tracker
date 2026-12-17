// @vitest-environment jsdom
/** The two counts say what each counts, and every story row carries its time in the reader's zone. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

import { IntelligenceFeed } from '@/components/intelligence/IntelligenceFeed';
import type { IntelligenceItem } from '@/lib/intelligence';

afterEach(cleanup);
const item = (over: Partial<IntelligenceItem>): IntelligenceItem => ({
  id: 'a', tickers: ['NVDA'], sourceType: 'news', sourceName: 'Reuters', sourceDomain: 'reuters.com', category: 'Earnings' as never,
  headline: 'Chip maker beats', summary: 's', publishedAt: '2026-12-09T22:30:00Z', sentiment: 'positive', relevance: 'high', hypeImpact: 'steady', ...over,
}) as IntelligenceItem;

describe('/intelligence counts and times', () => {
  it('says what the story figure counts and what each name\'s count is', () => {
    const feed = [item({}), item({ id: 'b', headline: 'Another', tickers: [] })];
    render(<IntelligenceFeed source="live" feed={feed} hypeMap={{ NVDA: { ticker: 'NVDA', hypeScore: 90, recentCount: 531, trend: 'rising' as const } }} />);
    expect(screen.getByText(/The newest 2, 1 tagged to the names in them/)).toBeTruthy();
    expect(screen.getByText('531 strong stories in 7 days')).toBeTruthy();
    expect(screen.getByText(/Counted over the last 7 days across every story Lyra holds/)).toBeTruthy();
  });

  it('puts the time of each story on its row, in the reader\'s zone', () => {
    const { container } = render(<IntelligenceFeed source="live" zone="Australia/Sydney" feed={[item({})]} hypeMap={{}} />);
    // 22:30 UTC is 9:30 in the morning of the next day in Sydney (summer time).
    expect(container.textContent).toMatch(/9:30\s?am · Reuters/);
    fireEvent.click(screen.getByRole('button', { name: /Chip maker beats/ }));
  });
});
