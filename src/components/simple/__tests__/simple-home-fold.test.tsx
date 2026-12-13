// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleHome } from '@/components/simple/SimpleHome';
import { demoDashboardData } from '@/lib/demo-data';

vi.mock('next/link', () => ({ default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a> }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('@/components/SourceFavicon', () => ({ SourceFavicon: () => null }));
const failures = vi.hoisted(() => ({ watch: false, story: false }));
vi.mock('@/components/simple/SimpleWatching', () => ({ SimpleWatching: () => {
  if (failures.watch) throw new Error('watch card failed');
  return <section data-testid="watch">watch</section>;
} }));
vi.mock('@/components/market-story/MarketStoryCard', () => ({ MarketStoryCard: () => {
  if (failures.story) throw new Error('story card failed');
  return <section data-testid="story">story</section>;
} }));

afterEach(() => {
  cleanup();
  failures.watch = false;
  failures.story = false;
});

const view = (over: Partial<Parameters<typeof SimpleHome>[0]> = {}) =>
  render(
    <SimpleHome
      data={{ ...demoDashboardData, mode: 'solo', generatedFrom: 'demo', portfolio: [], watchlist: [] }}
      news={[]}
      newsSource="live"
      awards={[]}
      awardsSource="mixed"
      govBackedCaps={[]}
      themes={[]}
      themeCount={0}
      setupStatus={{ signedIn: false, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false }}
      economySlot={<section data-testid="economy">economy</section>}
      {...over}
    />,
  );

describe('the lower modules are folded away on the first home (V5-027, V5-045)', () => {
  it('isolates a failed watch or market story card and retries only that card (V5-064)', () => {
    const silence = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      failures.watch = true;
      failures.story = true;
      const { container } = view();
      const watch = within(container).getByText('Names you watch').closest('section') as HTMLElement;
      const market = container.querySelector('details[data-fold="market-today"]') as HTMLElement;
      expect(within(watch).getByText('This part did not load.')).toBeTruthy();
      expect(within(market).getByText('This part did not load.')).toBeTruthy();
      expect(within(container).getByText('Your book')).toBeTruthy();
      failures.watch = false;
      fireEvent.click(within(watch).getByRole('button', { name: 'Try again' }));
      expect(within(watch).getByTestId('watch')).toBeTruthy();
      expect(within(market).getByText('This part did not load.')).toBeTruthy();
    } finally {
      silence.mockRestore();
    }
  });

  it('keeps both existing market and government folds inside Explore more', () => {
    const { container } = view();
    const more = container.querySelector('details[data-fold="more-on-home"]') as HTMLDetailsElement;
    expect(more.open).toBe(false);
    const market = container.querySelector('details[data-fold="market-today"]') as HTMLDetailsElement;
    expect(market.open).toBe(false);
    expect(market.querySelector('summary')?.className).toContain('min-h-11');
    expect(within(market).getByTestId('economy')).toBeTruthy();
    expect(within(market).getByTestId('story')).toBeTruthy();
    const gov = container.querySelector('details[data-fold="government-and-themes"]') as HTMLDetailsElement;
    expect(gov.open).toBe(false);
    expect(within(gov).getByText('Where government money went')).toBeTruthy();
    expect(within(gov).getByText('What is running right now')).toBeTruthy();
  });

  it('keeps the reader’s names and coming up outside the fold', () => {
    const { container } = view();
    const outside = (text: string) => {
      const heading = within(container).getByText(text);
      expect(heading.closest('details')).toBeNull();
    };
    for (const text of ['Names you watch', 'Your book', 'Coming up']) outside(text);
    expect(within(container).getByText('Setups turning up').closest('details')).toBeTruthy();
    expect(container.textContent).not.toContain('What moved');
  });

  it('shows no What moved box when the news feed is not connected', () => {
    const { container } = view({ newsSource: 'sample' });
    expect(container.textContent).not.toContain('What moved');
    expect(container.textContent).not.toContain('Example headlines');
  });
});
