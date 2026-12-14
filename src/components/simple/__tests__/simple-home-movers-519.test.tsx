// @vitest-environment jsdom
/**
 * Row 519, audit A2: Home says what moved, in three lines at most, from real scan reads only,
 * whether or not there are headlines (since the widget Home the headlines run on the news tape). The 13 Dec walk saw no "What moved" on Solo because the box was
 * headlines only and Solo has no news feed.
 */
import type { ReactNode } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { topMovers } from '@/components/simple/SimpleHome';
import { AllWidgets } from './home-widgets';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/link', () => ({ default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a> }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('@/components/SourceFavicon', () => ({ SourceFavicon: () => null }));
vi.mock('@/components/simple/SimpleWatching', () => ({ SimpleWatching: () => <section>watch</section> }));
vi.mock('@/components/simple/SimpleBook', () => ({ SimpleBook: () => <section>book</section> }));
vi.mock('@/components/market-story/MarketStoryCard', () => ({ MarketStoryCard: () => <section>story</section> }));

afterEach(cleanup);

const base = demoDashboardData.signals[0];
const row = (symbol: string, priceChange1d: number, extra: Partial<typeof base> = {}) =>
  ({ ...base, symbol, companyName: `${symbol} Inc`, priceChange1d, scoredOn: 'daily', sample: false, priceFinal: true, ...extra }) as typeof base;

/** A Solo screen whose rows were recomputed from public daily prices, plus one row whose refresh failed. */
const solo: DashboardData = {
  ...demoDashboardData,
  mode: 'solo',
  generatedFrom: 'demo',
  portfolio: [],
  watchlist: [],
  signals: [row('AAA', 1.2), row('BBB', -6.5), row('CCC', 0), row('DDD', 3.1), row('EEE', 2.4), row('ZZZ', 9.9, { sample: true })],
};

const view = (data: DashboardData) =>
  render(
    <AllWidgets
      data={data}
      awards={[]}
      awardsSource="mixed"
      govBackedCaps={[]}
      themes={[]}
      themeCount={0}
      setupStatus={{ signedIn: false, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false }}
    />,
  );

describe('What moved without headlines (row 519, A2)', () => {
  it('lists the three biggest real moves, either way, biggest first', () => {
    view(solo);
    const box = screen.getByText('What moved').closest('section, div') as HTMLElement;
    const list = document.querySelector('[data-movers]') as HTMLElement;
    expect(box).toBeTruthy();
    const symbols = within(list).getAllByRole('link').map((link) => link.getAttribute('href')?.replace('/tickers/', ''));
    expect(symbols).toEqual(['BBB', 'DDD', 'EEE']);
    expect(list.closest('section')?.textContent).toContain('Move to the last close');
  });

  it('never counts a sample row or a name that did not move', () => {
    expect(topMovers(solo).map((signal) => signal.symbol)).not.toContain('ZZZ');
    expect(topMovers(solo).map((signal) => signal.symbol)).not.toContain('CCC');
  });

  it('shows nothing from authored demo rows, which carry no real read', () => {
    view({ ...demoDashboardData, mode: 'solo', generatedFrom: 'demo', portfolio: [], watchlist: [] });
    expect(screen.queryByText('What moved')).toBeNull();
  });

  it('shows nothing when the scan is unavailable', () => {
    expect(topMovers({ ...solo, unavailable: true })).toEqual([]);
  });

  it('says a session still open is moving now, not a close', () => {
    view({ ...solo, signals: [row('OPEN', 4, { priceFinal: false })] });
    expect(document.querySelector('[data-movers]')?.closest('section')?.textContent).toContain('Moving in the session now');
  });
});
