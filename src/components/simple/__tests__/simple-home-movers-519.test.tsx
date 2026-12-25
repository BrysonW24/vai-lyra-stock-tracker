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
      governmentBacked={0}
      leadingThemes={[]}
      setupStatus={{ signedIn: false, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false }}
    />,
  );

describe('What moved without headlines (row 519, A2), up beside down', () => {
  it('shows the two biggest real rises beside the two biggest falls, biggest first', () => {
    view(solo);
    const list = document.querySelector('[data-movers]') as HTMLElement;
    const side = (label: string) => within(within(list).getByText(label).parentElement as HTMLElement).getAllByRole('link').map((link) => link.getAttribute('href')?.replace('/tickers/', ''));
    expect(side('Up')).toEqual(['DDD', 'EEE']);
    expect(side('Down')).toEqual(['BBB']);
    expect(list.textContent).toContain('+3.1%');
    expect(list.textContent).toContain('-6.5%');
  });

  it("names each mover's group in the worker's own words, and gives the company alone when no group is known", () => {
    view({
      ...solo,
      tickers: [
        { ...demoDashboardData.tickers[0], symbol: 'DDD', category: 'semiconductor' },
        { ...demoDashboardData.tickers[0], symbol: 'BBB', category: 'not_a_group' },
      ],
    });
    const list = document.querySelector('[data-movers]') as HTMLElement;
    const line = (symbol: string) => (list.querySelector(`a[href="/tickers/${symbol}"]`) as HTMLElement).textContent ?? '';
    expect(line('DDD')).toContain('DDD Inc · Semiconductors');
    expect(line('BBB')).toContain('BBB Inc');
    expect(line('BBB')).not.toContain('·');
  });

  it('never counts a sample row or a name that did not move', () => {
    const { up, down } = topMovers(solo);
    const symbols = [...up, ...down].map((signal) => signal.symbol);
    expect(symbols).not.toContain('ZZZ');
    expect(symbols).not.toContain('CCC');
  });

  it('shows nothing from authored demo rows, which carry no real read', () => {
    view({ ...demoDashboardData, mode: 'solo', generatedFrom: 'demo', portfolio: [], watchlist: [] });
    expect(screen.queryByText('What moved')).toBeNull();
  });

  it('shows nothing when the scan is unavailable', () => {
    expect(topMovers({ ...solo, unavailable: true })).toEqual({ up: [], down: [] });
  });

  it('says a session still open is moving now, not a close', () => {
    view({ ...solo, signals: [row('OPEN', 4, { priceFinal: false })] });
    expect(document.querySelector('[data-movers]')?.closest('section')?.textContent).toContain('Moving in the session now');
  });

  it('names one day over the rows only when they share it, and otherwise gives each row its own', () => {
    vi.useFakeTimers({ now: new Date('2026-12-26T01:00:00Z'), toFake: ['Date'] });
    try {
      const closed = (symbol: string, move: number, priceDay: string) => row(symbol, move, { priceDay });
      const card = (signals: DashboardData['signals']) => {
        view({ ...solo, signals });
        const words = document.querySelector('[data-movers]')!.closest('section')!.textContent ?? '';
        const line = (symbol: string) => document.querySelector(`[data-movers] a[href="/tickers/${symbol}"]`)?.textContent ?? '';
        const read = { words, up: line('NVDA'), down: line('BHP.AX') };
        cleanup();
        return read;
      };
      const same = card([closed('NVDA', 4, '2026-12-24'), closed('BHP.AX', -3, '2026-12-24')]);
      expect(same.words).toMatch(/^What movedThursday/);
      expect(same.up).not.toContain('Thursday');
      const apart = card([closed('NVDA', 4, '2026-12-23'), closed('BHP.AX', -3, '2026-12-24')]);
      expect(apart.words).toMatch(/^What movedUp|^What moved(?!Thursday|Wednesday)/);
      expect(apart.up).toContain('on Wednesday');
      expect(apart.down).toContain('on Thursday');
    } finally {
      vi.useRealTimers();
    }
  });
});
