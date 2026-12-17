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
    render(<IntelligenceFeed source="live" feed={feed} hypeMap={{ NVDA: { ticker: 'NVDA', recentCount: 531, computedAt: '2026-12-16T10:00:00Z' } }} />);
    expect(screen.getByText(/The newest 2, from .*; 1 tagged to the names in them; Not the per-name counts, which cover 7 days/)).toBeTruthy();
    expect(screen.getByText('531')).toBeTruthy();
    expect(screen.getByText(/Relevant stories in the last news read \(.*16 Dec\), covering 7 days/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/rising|cooling|hype/i);
  });

  it('puts the time of each story on its row, in the reader\'s zone', () => {
    const { container } = render(<IntelligenceFeed source="live" zone="Australia/Sydney" feed={[item({})]} hypeMap={{}} />);
    // 22:30 UTC is 9:30 in the morning of the next day in Sydney (summer time).
    expect(container.textContent).toContain('9:30am · Reuters');
    // Only plain characters: no narrow no-break space (U+202F) or no-break space before am/pm.
    const rowLine = /\d+:\d+am · Reuters/.exec(container.textContent ?? '')![0];
    expect(rowLine).not.toMatch(/[\u00a0\u202f]/);
    fireEvent.click(screen.getByRole('button', { name: /Chip maker beats/ }));
  });
});

describe('names are ordered by story count, never a score', () => {
  it('lists the busiest name first', () => {
    const hypeMap = { AMD: { ticker: 'AMD', recentCount: 18 }, NVDA: { ticker: 'NVDA', recentCount: 531 }, TSM: { ticker: 'TSM', recentCount: 40 } };
    const { container } = render(<IntelligenceFeed source="live" feed={[item({})]} hypeMap={hypeMap} />);
    const order = Array.from(container.querySelectorAll('button[aria-pressed]')).map((b) => b.textContent ?? '').filter((t) => /^(NVDA|AMD|TSM)/.test(t)).map((t) => t.replace(/^(NVDA|AMD|TSM).*/, '$1'));
    expect(order).toEqual(['NVDA', 'TSM', 'AMD']);
  });
});
