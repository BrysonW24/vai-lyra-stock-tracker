// @vitest-environment jsdom
/**
 * "Names you watch" on Simple home (board rows 505 and 519; audit V5-027) and the release list
 * that opens on the last five (audit v5, A10). Renders the real components and reads the nodes.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductUpdatesTimeline } from '@/components/ProductUpdatesTimeline';
import { HomeFrame, type SimpleHomeProps } from './home-widgets';
import { SimpleWatching } from '@/components/simple/SimpleWatching';
import { demoDashboardData } from '@/lib/demo-data';
import type { LocalQuotes } from '@/lib/local-dashboard';
import { RELEASES } from '@/lib/version';
import { readerReleases } from '@/lib/release-reader';
import type { DashboardData, SignalRow, WatchlistRow } from '@/types/scanner';

const quotes: { current: LocalQuotes } = { current: {} };
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => quotes.current }));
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
  store();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('Names you watch, in Solo', () => {
  it('a scored name shows its company, sector, score and word, and links to its page', () => {
    store([{ symbol: 'NVDA', targetBuyPrice: 125 }]);
    render(<SimpleWatching data={solo} />);
    const row = rowFor('NVDA');
    // The worker's group, in the same words Watchlist, Portfolio and Updates use.
    expect(row.textContent).toContain('Nvidia · AI infrastructure');
    expect(row.textContent).toMatch(/Score 62\s*Watch/);
    // Price and the reader's level are the Watchlist page's.
    expect(row.textContent).not.toMatch(/\$|level/);
    const link = within(row).getByRole('link');
    expect(link.getAttribute('href')).toBe('/tickers/NVDA');
    expect(link.getAttribute('data-prefetch')).toBe('false');
  });

  it('a name Lyra does not score says so, and an authored sample score is never shown', () => {
    store([{ symbol: 'BHP.AX' }, { symbol: 'NVDA' }]);
    render(<SimpleWatching data={{ ...solo, signals: [{ ...NVDA, sample: true }] }} />);
    expect(rowFor('BHP.AX').textContent).toContain('Not scored');
    expect(rowFor('NVDA').textContent).toContain('Not scored');
  });

  it('an empty list is one quiet line with no button', () => {
    const { container } = render(<SimpleWatching data={solo} />);
    expect(screen.getByText('No names yet')).toBeTruthy();
    expect([...container.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/watchlist']);
    expect(container.querySelector('button')).toBeNull();
  });
});

describe('Names you watch, on an account', () => {
  const watched = (symbol: string): WatchlistRow => ({ ...demoDashboardData.watchlist[0]!, symbol, companyName: symbol });

  it('shows the account names, three at most, with no sample label', () => {
    const symbols = ['NVDA', 'AAA', 'BBB', 'CCC', 'DDD', 'EEE'];
    const { container } = render(<SimpleWatching data={{ ...solo, mode: 'supabase', generatedFrom: 'supabase', watchlist: symbols.map(watched) }} />);
    expect(container.querySelectorAll('li:has(a)')).toHaveLength(3);
    expect([...container.querySelectorAll('li')].at(-1)?.textContent).toContain('What changed on my watchlist?');
    expect(screen.getByText('+3 more on your watchlist')).toBeTruthy();
    expect(container.textContent).not.toMatch(/Example/);
  });

  it('puts the strongest first, and a name Lyra does not score after every scored one', () => {
    const symbols = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE'];
    const signals = [
      signal({ symbol: 'BBB', companyName: 'BBB', score: 40 }),
      signal({ symbol: 'CCC', companyName: 'CCC', score: 91 }),
      signal({ symbol: 'DDD', companyName: 'DDD', score: 67 }),
      signal({ symbol: 'EEE', companyName: 'EEE', score: 99, sample: true }),
    ];
    const { container } = render(
      <SimpleWatching data={{ ...solo, mode: 'supabase', generatedFrom: 'supabase', watchlist: symbols.map(watched), signals }} />,
    );
    const order = [...container.querySelectorAll('li:has(a)')].map((li) => li.querySelector('a')?.getAttribute('href')?.replace('/tickers/', ''));
    // AAA has no score and EEE's is a sample, so both go after the three real scores.
    expect(order).toEqual(['CCC', 'DDD', 'BBB']);
    expect(screen.getByText('+2 more on your watchlist')).toBeTruthy();
  });

  it('a list that did not load is not called empty', () => {
    render(<SimpleWatching data={{ ...solo, mode: 'supabase', generatedFrom: 'supabase', unavailable: true }} />);
    expect(screen.getByText('Your names did not load.')).toBeTruthy();
    expect(screen.getByText('This is not an empty list.')).toBeTruthy();
    expect(screen.queryByText('No names yet')).toBeNull();
  });
});

describe('Simple home', () => {
  it('lists the names you watch straight after your book', () => {
    const props: SimpleHomeProps = {
      data: solo,
      governmentBacked: 0,
      leadingThemes: [],
      setupStatus: { signedIn: false, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false } as SimpleHomeProps['setupStatus'],
    };
    store([{ symbol: 'NVDA' }]);
    render(<HomeFrame {...props} />);
    const titles = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(titles.slice(0, 2)).toEqual(['Your portfolio', 'Names you watch']);
    const section = screen.getByRole('heading', { name: 'Names you watch' }).closest('section') as HTMLElement;
    expect(within(section).getByRole('link', { name: /Open watchlist/ }).getAttribute('href')).toBe('/watchlist');
    expect(within(section).getByText('NVDA')).toBeTruthy();
  });
});

describe('the release list (A10)', () => {
  // The list reads releases as readers see them (learn-whats-new.html, 20 Dec): each row says
  // "0.551.0 · 20 Dec", and the older ones, with their search, sit behind one "Show older" row.
  const READER = readerReleases(RELEASES);
  const versions = (container: HTMLElement) => Array.from(container.querySelectorAll('ol > li')).length;
  const older = (container: HTMLElement) => container.querySelectorAll('ol[aria-label="Older releases"] > li').length;
  const showOlder = () => screen.getByRole('button', { name: /^Show older/ });

  it('opens on the last five releases, with the rest behind one button', () => {
    const { container } = render(<ProductUpdatesTimeline />);
    // The newest has a card of its own (learn-whats-new-v3.html); the four before it are rows.
    expect(versions(container)).toBe(4);
    expect(container.textContent).toContain(`${READER[0]!.version} ·`);
    expect(container.textContent).not.toContain(`${READER[5]!.version} ·`);

    const button = showOlder();
    expect(button.textContent).toBe(`Show older ${READER.length - 5} more`);
    expect(button.className).toContain('min-h-[52px]');
    fireEvent.click(button);
    expect(versions(container)).toBe(29);
    expect(container.textContent).toContain(`${READER[5]!.version} ·`);
  });

  it('a search looks through every release, not only the ones on screen', () => {
    const old = READER.at(-1)!;
    const { container } = render(<ProductUpdatesTimeline />);
    expect(container.textContent).not.toContain(`${old.version} ·`);
    fireEvent.click(showOlder());
    fireEvent.change(screen.getByLabelText('Search older updates'), { target: { value: `v${old.version}` } });
    expect(container.textContent).toContain(old.title);
    expect(screen.queryByRole('button', { name: /^Show older/ })).toBeNull();
  });

  it('pressing Older and then searching starts the search from its own first page', () => {
    const { container } = render(<ProductUpdatesTimeline />);
    fireEvent.click(showOlder());
    fireEvent.click(showOlder());
    expect(older(container)).toBe(50);
    fireEvent.change(screen.getByLabelText('Search older updates'), { target: { value: 'the' } });
    expect(older(container)).toBeLessThanOrEqual(25);
  });
});
