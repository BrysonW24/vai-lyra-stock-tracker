// @vitest-environment jsdom
/**
 * Home's "Ones to watch" takes its 30-day lines through a slot (home-v3.html, the founder's rule 16: every
 * chart shows its time). The page passes the card inside Suspense, so the lines stream in; with no slot the
 * card is drawn without lines. Either way there is one card, in the same place.
 */
import type { ReactNode } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleSetups } from '@/components/simple/SimpleSetups';
import { AllWidgets } from './home-widgets';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData, SignalRow } from '@/types/scanner';

vi.mock('next/link', () => ({ default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a> }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('@/components/SourceFavicon', () => ({ SourceFavicon: () => null }));
vi.mock('@/components/simple/SimpleWatching', () => ({ SimpleWatching: () => <section>watch</section> }));
vi.mock('@/components/simple/SimpleBook', () => ({ SimpleBook: () => <section>book</section> }));
vi.mock('@/components/market-story/MarketStoryCard', () => ({ MarketStoryCard: () => <section>story</section> }));

afterEach(cleanup);

const base = demoDashboardData.signals[0]!;
/** A strong setup with one reason, as a stored scan row: its volume is twice its usual. */
const strong = (symbol: string): SignalRow => ({
  ...base, symbol, companyName: `${symbol} Inc`, score: 91, status: 'strong_setup', sample: false, close: 182.4, priceChange1d: 1.2,
  priceFinal: true, priceDay: '2026-12-11', scoredOn: 'daily', volumeRatio: 2, distanceFromLow: 30, priceVsSma50: -4,
});
/** What Production returns for a visitor with an account and nothing in it. */
const data = { ...demoDashboardData, mode: 'supabase', generatedFrom: 'supabase', signals: [strong('AAA'), strong('BBB')], watchlist: [], portfolio: [] } as DashboardData;
const CLOSES = [10, 11, 12].map((close, index) => ({ day: `2026-12-0${index + 7}`, close }));

const view = (setupsSlot?: ReactNode) =>
  render(
    <AllWidgets
      data={data}
      governmentBacked={0}
      leadingThemes={[]}
      setupStatus={{ signedIn: true, profileComplete: true, hasPortfolio: false, hasWatchlist: false, hasNotifications: false }}
      setupsSlot={setupsSlot}
    />,
  );
const widget = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-widget="setups"]')!;

describe('Ones to watch on Home, with and without its lines', () => {
  it('draws the card with no line when the page passes no slot', () => {
    const { container } = view();
    expect(within(widget(container)).getByRole('heading', { name: 'Ones to watch' })).toBeTruthy();
    expect(widget(container).querySelector('svg[viewBox="0 0 100 100"]')).toBeNull();
    expect(widget(container).textContent).not.toContain('lines show 30 days');
  });

  it('draws what the slot holds in the card’s place: one card, with a line for each name read', () => {
    const { container } = view(<SimpleSetups data={data} lines={{ AAA: CLOSES }} />);
    expect(screen.getAllByRole('heading', { name: 'Ones to watch' })).toHaveLength(1);
    const rows = within(widget(container)).getAllByRole('listitem');
    const lineIn = (symbol: string) => rows.find((row) => row.textContent?.includes(symbol))?.querySelector('svg[viewBox="0 0 100 100"]') ?? null;
    expect(lineIn('AAA')).not.toBeNull();
    // BBB's closes were not read, so its row stands without a line.
    expect(lineIn('BBB')).toBeNull();
    expect(widget(container).textContent).toContain('lines show 30 days');
  });
});
