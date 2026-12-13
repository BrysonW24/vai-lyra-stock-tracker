// @vitest-environment jsdom
/**
 * "Names you watch" on Simple home (board rows 505 and 519; audit V5-027) and the release list
 * that opens on the last five (audit v5, A10). Renders the real components and reads the nodes.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductUpdatesTimeline } from '@/components/ProductUpdatesTimeline';
import { HomeFrame, type SimpleHomeProps } from './home-widgets';
import { SimpleWatching, WATCH_PRICE_WAIT_MS } from '@/components/simple/SimpleWatching';
import { demoDashboardData } from '@/lib/demo-data';
import type { SplitHistory } from '@/lib/level-splits';
import type { LocalQuotes } from '@/lib/local-dashboard';
import { RELEASES } from '@/lib/version';
import type { DashboardData, SignalRow, WatchlistRow } from '@/types/scanner';

const quotes: { current: LocalQuotes } = { current: {} };
const splits: { current: SplitHistory } = { current: { splits: [] } };
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => quotes.current }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => splits.current }));
vi.mock('next/link', () => ({
  default: ({ href, children, className, prefetch }: { href: string; children: ReactNode; className?: string; prefetch?: boolean }) => (
    <a href={href} className={className} data-prefetch={String(prefetch)}>
      {children}
    </a>
  ),
}));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('@/components/SourceFavicon', () => ({ SourceFavicon: () => null }));

const template = demoDashboardData.signals[0]!;
const signal = (over: Partial<SignalRow>): SignalRow => ({ ...template, sample: false, ...over });
const NVDA = signal({ symbol: 'NVDA', companyName: 'Nvidia', close: 132.5, priceChange1d: -1.2, status: 'watchlist_setup', score: 62 });
const solo: DashboardData = { ...demoDashboardData, mode: 'solo', generatedFrom: 'demo', portfolio: [], watchlist: [], signals: [NVDA] };

function store(watchlist: unknown[] = []) {
  const map = new Map<string, string>([['lyra.watchlist.items', JSON.stringify(watchlist)]]);
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) },
  });
}
const rowFor = (symbol: string) => screen.getByText(symbol).closest('li') as HTMLElement;

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
  quotes.current = {};
  splits.current = { splits: [] };
  store();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('Names you watch, in Solo', () => {
  it('a scored name shows its price, today\'s move, the status with its score, and the distance to the level', () => {
    store([{ symbol: 'NVDA', targetBuyPrice: 125, levelSetAt: '2026-12-01T00:00:00Z' }]);
    render(<SimpleWatching data={solo} />);
    const row = rowFor('NVDA');
    expect(row.textContent).toContain('Nvidia');
    expect(row.textContent).toContain('$132.50');
    expect(row.textContent).toContain('-1.2%');
    expect(row.textContent).toContain('Watchlist Setup - score 62. 6.0% above your level of $125.00');
    const link = within(row).getByRole('link');
    expect(link.getAttribute('href')).toBe('/tickers/NVDA');
    expect(link.getAttribute('data-prefetch')).toBe('false');
  });

  it('a name with no level shows only how Lyra reads it', () => {
    store([{ symbol: 'NVDA' }]);
    render(<SimpleWatching data={solo} />);
    expect(rowFor('NVDA').textContent).toContain('Watchlist Setup - score 62');
    expect(rowFor('NVDA').textContent).not.toMatch(/your level/i);
  });

  it('at or under the level says so, and a level whose splits could not be read says that', () => {
    store([{ symbol: 'NVDA', targetBuyPrice: 140 }]);
    const { unmount } = render(<SimpleWatching data={solo} />);
    expect(rowFor('NVDA').textContent).toContain('At or below your level of $140.00');
    unmount();

    splits.current = null;
    render(<SimpleWatching data={solo} />);
    expect(rowFor('NVDA').textContent).toContain('Your level of $140.00 could not be checked for a share split');
    expect(rowFor('NVDA').textContent).not.toMatch(/above your level|at or below/i);
  });

  it('while the split history is still being read, it says it is checking, not that the check failed', () => {
    store([{ symbol: 'NVDA', targetBuyPrice: 125 }]);
    splits.current = undefined;
    render(<SimpleWatching data={solo} />);
    expect(rowFor('NVDA').textContent).toContain('Checking your level of $125.00 for share splits');
    expect(rowFor('NVDA').textContent).not.toMatch(/could not be checked|above your level/i);
  });

  it('a name Lyra does not score is a skeleton until its price is read, then price only, in its own currency', () => {
    store([{ symbol: 'CBA.AX' }]);
    const { container, rerender } = render(<SimpleWatching data={solo} />);
    expect(container.querySelector('[data-skeleton]')).toBeTruthy();
    expect(container.textContent).not.toMatch(/CBA|No price|\$0\.00/);

    quotes.current = { 'CBA.AX': { price: 151.2, currency: 'AUD' } };
    rerender(<SimpleWatching data={solo} />);
    const row = rowFor('CBA.AX');
    expect(row.textContent).toContain('A$151.20');
    expect(row.textContent).toContain('Not scored by Lyra, price only');
    expect(row.textContent).toContain('No move read');
  });

  it('after the wait, a name with no price says so and shows no made-up figure', () => {
    vi.useFakeTimers();
    store([{ symbol: 'CBA.AX' }]);
    const { container } = render(<SimpleWatching data={solo} />);
    act(() => void vi.advanceTimersByTime(WATCH_PRICE_WAIT_MS));
    expect(container.querySelector('[data-skeleton]')).toBeNull();
    expect(rowFor('CBA.AX').textContent).toContain('No price just now');
    expect(container.textContent).not.toMatch(/\$0\.00|0\.0%/);
  });

  it('a score that is only a sample is not shown as Lyra\'s read', () => {
    store([{ symbol: 'NVDA' }]);
    quotes.current = { NVDA: { price: 131, currency: 'USD' } };
    render(<SimpleWatching data={{ ...solo, signals: [{ ...NVDA, sample: true }] }} />);
    expect(rowFor('NVDA').textContent).toContain('Not scored by Lyra, price only');
    expect(rowFor('NVDA').textContent).toContain('$131.00');
    expect(rowFor('NVDA').textContent).not.toMatch(/score 62|132\.50/);
  });

  it('an empty watchlist is one sentence and one 44px action', () => {
    render(<SimpleWatching data={solo} />);
    expect(screen.getByText(/No names on your watchlist yet/)).toBeTruthy();
    const action = screen.getByRole('link', { name: 'Add a name to watch' });
    expect(action.className).toContain('min-h-11');
    expect(action.getAttribute('href')).toBe('/onboarding?beat=watchlist&only=1');
  });

  it('shows five names and says how many more there are', () => {
    store(['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG'].map((symbol) => ({ symbol })));
    quotes.current = Object.fromEntries(['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG'].map((symbol) => [symbol, { price: 10, currency: 'USD' }]));
    const { container } = render(<SimpleWatching data={solo} />);
    expect(container.querySelectorAll('li')).toHaveLength(5);
    expect(container.textContent).toContain('+2 more on your watchlist');
  });
});

describe('Names you watch, on an account and on the demo tour', () => {
  const watched: WatchlistRow = {
    ...demoDashboardData.watchlist[0]!,
    symbol: 'NVDA',
    companyName: 'Nvidia',
    targetBuyZone: 125,
    currentPrice: 132.5,
    distanceToTarget: 6,
    signalScore: 62,
    signalStatus: 'watchlist_setup',
    levelUnchecked: false,
  };
  const account: DashboardData = { ...solo, mode: 'supabase', generatedFrom: 'supabase', watchlist: [watched] };

  it('an account\'s rows are shown as the server sent them, with no sample label', () => {
    const { container } = render(<SimpleWatching data={account} />);
    expect(rowFor('NVDA').textContent).toContain('Watchlist Setup - score 62. 6.0% above your level of $125.00');
    expect(container.querySelector('[data-label]')).toBeNull();
  });

  it('an account with nothing watched is sent to the watchlist page', () => {
    render(<SimpleWatching data={{ ...account, watchlist: [] }} />);
    expect(screen.getByRole('link', { name: 'Add a name to watch' }).getAttribute('href')).toBe('/watchlist');
  });

  it('the demo tour\'s names carry the sample label', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    const { container } = render(<SimpleWatching data={{ ...account, mode: 'demo', generatedFrom: 'demo' }} />);
    expect(container.querySelector('[data-label="sample"]')?.textContent).toContain('Example names, not yours');
  });
});

describe('Simple home', () => {
  it('lists the names you watch straight after your book', () => {
    const props: SimpleHomeProps = {
      data: solo,
      awards: [],
      awardsSource: 'live',
      govBackedCaps: [],
      themes: [],
      themeCount: 0,
      setupStatus: { signedIn: false, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false } as SimpleHomeProps['setupStatus'],
    };
    store([{ symbol: 'NVDA' }]);
    render(<HomeFrame {...props} />);
    const titles = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(titles.slice(0, 2)).toEqual(['Your book', 'Names you watch']);
    const section = screen.getByRole('heading', { name: 'Names you watch' }).closest('section') as HTMLElement;
    expect(within(section).getByRole('link', { name: /Open watchlist/ }).getAttribute('href')).toBe('/watchlist');
    expect(within(section).getByText('NVDA')).toBeTruthy();
  });
});

describe('the release list (A10)', () => {
  const versions = (container: HTMLElement) => Array.from(container.querySelectorAll('ol > li')).length;

  it('opens on the last five releases, with the rest behind one button', () => {
    const { container } = render(<ProductUpdatesTimeline />);
    expect(versions(container)).toBe(5);
    expect(container.textContent).toContain(`v${RELEASES[0]!.version}`);
    expect(container.textContent).not.toContain(`v${RELEASES[5]!.version}`);

    const older = screen.getByRole('button', { name: /Older releases/ });
    expect(older.textContent).toBe(`Older releases: show 25 more of ${RELEASES.length - 5}`);
    expect(older.className).toContain('min-h-[44px]');
    fireEvent.click(older);
    expect(versions(container)).toBe(30);
    expect(container.textContent).toContain(`v${RELEASES[5]!.version}`);
  });

  it('a search looks through every release, not only the ones on screen', () => {
    const old = RELEASES.at(-1)!;
    const { container } = render(<ProductUpdatesTimeline />);
    expect(container.textContent).not.toContain(`v${old.version}`);
    fireEvent.change(screen.getByLabelText('Search updates'), { target: { value: `v${old.version}` } });
    expect(container.textContent).toContain(old.title);
    expect(screen.queryByRole('button', { name: /Older releases/ })).toBeNull();
  });

  it('pressing Older and then searching starts the search from its own first page', () => {
    const { container } = render(<ProductUpdatesTimeline />);
    fireEvent.click(screen.getByRole('button', { name: /Older releases/ }));
    fireEvent.change(screen.getByLabelText('Search updates'), { target: { value: 'the' } });
    expect(versions(container)).toBeLessThanOrEqual(25);
  });
});
