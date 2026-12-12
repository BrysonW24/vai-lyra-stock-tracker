// @vitest-environment jsdom
/** Audit V4-151 (row 464): Simple home is one column on a phone and two from 1100px, the book on the left and the news on the right. */
import { cleanup, render, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleHome, type SimpleHomeProps } from '@/components/simple/SimpleHome';
import { demoDashboardData } from '@/lib/demo-data';

vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('next/link', () => ({ default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a> }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('@/components/SourceFavicon', () => ({ SourceFavicon: () => null }));

afterEach(cleanup);

const view = (news: SimpleHomeProps['news'] = []) =>
  render(
    <SimpleHome
      data={{ ...demoDashboardData, mode: 'solo', generatedFrom: 'demo', portfolio: [], watchlist: [] }}
      news={news}
      newsSource="live"
      awards={[]}
      awardsSource="mixed"
      govBackedCaps={[]}
      themes={[]}
      themeCount={0}
      setupStatus={{ signedIn: false, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false }}
      economySlot={<section data-testid="economy">economy</section>}
    />,
  );

describe('Simple home columns', () => {
  it('puts the book and watchlist on the left, then news, calendar and discovery on the right', () => {
    const { container } = view([{
      id: 'read-1', tickers: ['NVDA'], sourceType: 'news', sourceName: 'Source', sourceDomain: 'example.com',
      category: 'Earnings', headline: 'A real headline', summary: 'A summary', publishedAt: '2026-12-12T00:00:00Z',
      sentiment: 'neutral', relevance: 'medium', hypeImpact: 'steady',
    }]);
    const left = container.querySelector('[data-column="book"]') as HTMLElement;
    const right = container.querySelector('[data-column="news"]') as HTMLElement;
    expect(left && right).toBeTruthy();
    expect(within(left).getByText('Your book')).toBeTruthy();
    expect(within(left).getByText('Names you watch')).toBeTruthy();
    expect(within(right).getByText('What moved')).toBeTruthy();
    expect(within(right).getByText('Coming up')).toBeTruthy();
    expect(within(right).getByTestId('economy')).toBeTruthy();
    expect(within(right).getByText('Where government money went')).toBeTruthy();
    expect(within(right).getByText('What is running right now')).toBeTruthy();
    expect(within(left).queryByText('What moved')).toBeNull();
  });

  it('stays one column below 1100px and widens only from there', () => {
    const { container } = view();
    expect((container.firstChild as HTMLElement).className).toMatch(/max-w-2xl/);
    expect((container.firstChild as HTMLElement).className).toMatch(/min-\[1100px\]:max-w-6xl/);
    const grid = container.querySelector('[data-column="book"]')!.parentElement!;
    expect(grid.className).toMatch(/min-\[1100px\]:grid-cols-2/);
    expect(grid.className).not.toMatch(/(^|\s)grid-cols-2/);
  });
});
