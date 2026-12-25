// @vitest-environment jsdom
/**
 * Row 519, audit A2: Home says what moved, as bars from one line, from real scan reads only,
 * whether or not there are headlines (since the widget Home the headlines run on the news tape). The 13 Dec walk saw no such card on Solo because the box was
 * headlines only and Solo has no news feed.
 */
import type { ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { biggestMoves, moveDays } from '@/components/simple/SimpleBiggestMoves';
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

const bars = () => [...document.querySelectorAll('[data-movers] li')].map((line) => line.textContent);
const symbols = (data: DashboardData) => biggestMoves(data).map((signal) => signal.symbol);

describe('Biggest moves in what Lyra scans (row 519, A2; home-v3.html frame 1c)', () => {
  it('draws the rises from the largest, then the falls to the largest, each with its bar and figure', () => {
    view(solo);
    expect(bars()).toEqual(['DDD+3.1%', 'EEE+2.4%', 'AAA+1.2%', 'BBB-6.5%']);
    expect([...document.querySelectorAll('[data-movers] [data-bar]')].map((bar) => bar.getAttribute('data-bar'))).toEqual(['up', 'up', 'up', 'down']);
    expect(screen.getByRole('heading', { name: 'Biggest moves in what Lyra scans' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open radar' }).getAttribute('href')).toBe('/radar');
  });

  it('ends with its question for Ask, after the bars and never on example data', () => {
    view(solo);
    const card = document.querySelector('[data-movers]')!.closest('section')!;
    expect([...card.querySelectorAll('button')].map((button) => button.textContent)).toEqual(['Ask about thisWhat moved the market today?']);
    expect(card.lastElementChild!.lastElementChild!.textContent).toBe('Ask about thisWhat moved the market today?');
    cleanup();
    view({ ...solo, mode: 'demo', generatedFrom: 'supabase' });
    expect(document.querySelector('[data-movers]')!.closest('section')!.querySelector('button')).toBeNull();
  });

  it('keeps three on each side, the largest ones', () => {
    const many = [5, 1, 4, 2, -1, -5, -3, -2].map((move) => row(`M${move}`, move));
    expect(symbols({ ...solo, signals: many })).toEqual(['M5', 'M4', 'M2', 'M-2', 'M-3', 'M-5']);
  });

  it('never counts a sample row or a name that did not move', () => {
    expect(symbols(solo)).not.toContain('ZZZ');
    expect(symbols(solo)).not.toContain('CCC');
  });

  it('shows nothing from authored demo rows, which carry no real read', () => {
    view({ ...demoDashboardData, mode: 'solo', generatedFrom: 'demo', portfolio: [], watchlist: [] });
    expect(document.querySelector('[data-movers]')).toBeNull();
    expect(screen.queryByText(/Biggest moves in what/)).toBeNull();
  });

  it('shows nothing when the scan is unavailable', () => {
    expect(biggestMoves({ ...solo, unavailable: true })).toEqual([]);
  });

  it('says a session still open is moving now, not a close', () => {
    view({ ...solo, signals: [row('OPEN', 4, { priceFinal: false })] });
    expect(document.querySelector('[data-movers]')?.closest('section')?.textContent).toContain('Moving in the session now');
  });

  const NOW = new Date('2026-12-26T01:00:00Z');
  const closed = (symbol: string, move: number, priceDay: string, extra: Partial<typeof base> = {}) => row(symbol, move, { priceDay, ...extra });

  it("names one day when the bars share it, and otherwise each market's own", () => {
    expect(moveDays([closed('NVDA', 4, '2026-12-24'), closed('BHP.AX', -3, '2026-12-24')], NOW)).toBe('Thursday');
    expect(moveDays([closed('NVDA', 4, '2026-12-23'), closed('BHP.AX', -3, '2026-12-24')], NOW)).toBe('US Wednesday · ASX Thursday');
    expect(moveDays([closed('NVDA', 4, '2026-12-23'), closed('BHP.AX', -3, '2026-12-24', { priceFinal: false })], NOW)).toBe('US Wednesday · ASX moving now');
  });

  it("leaves out a name still on an older day than its own market's newest, so no bar is under the wrong day", () => {
    const signals = [closed('NEW', 1, '2026-12-24'), closed('OLD', 20, '2026-12-22'), closed('BHP.AX', -3, '2026-12-23')];
    expect(symbols({ ...solo, signals })).toEqual(['NEW', 'BHP.AX']);
  });
});
