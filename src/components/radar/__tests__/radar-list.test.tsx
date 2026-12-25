// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RadarList } from '@/components/radar/RadarList';
import { demoDashboardData } from '@/lib/demo-data';
import { setupSymbols } from '@/lib/prime-setups';
import type { SignalRow, SignalStatus } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh, replace: () => {} }),
  usePathname: () => '/radar',
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  installMemoryStorage();
  refresh.mockClear();
  // Each test opens the list as a first visit: the list now keeps its choices on its own history entry.
  window.history.replaceState(null, '', '/radar');
});
afterEach(cleanup);

const base = demoDashboardData.signals[0];
const row = (symbol: string, score: number, status: SignalStatus, extra: Partial<SignalRow> = {}): SignalRow => ({
  ...base,
  symbol,
  companyName: `${symbol} Inc`,
  score,
  status,
  scoreDelta: 0,
  rsi: 55,
  histDelta: -0.1,
  distanceFromLow: 20,
  priceVsSma200: -5,
  volumeRatio: 1,
  sample: false,
  scoredOn: 'daily',
  lastUpdated: '2026-12-13T22:05:00Z',
  ...extra,
});

/** Eight names, highest score first: two strong, one forming, two weakening or worse. */
const SIGNALS: SignalRow[] = [
  row('HHH', 91, 'strong_setup', { scoreDelta: 2 }),
  row('GGG', 84, 'strong_setup', { rsi: 44 }),
  row('FFF', 66, 'watchlist_setup', { scoreDelta: 9 }),
  row('EEE', 52, 'no_signal'),
  row('DDD', 47, 'no_signal', { scoreDelta: 8 }),
  row('CCC', 40, 'weakening'),
  row('BBB', 35, 'no_signal'),
  row('AAA', 22, 'overextended'),
];

const list = (props: Partial<Parameters<typeof RadarList>[0]> = {}) => (
  <RadarList
    signals={SIGNALS}
    groups={{ HHH: 'Semiconductors' }}
    portfolioSymbols={[]}
    watchlistSymbols={['EEE']}
    solo={false}
    readAt="2026-12-13T22:05:00Z"
    readToday
    {...props}
  />
);
const draw = (props: Partial<Parameters<typeof RadarList>[0]> = {}) => render(list(props));

// The names in order, by the ticker page each one's Open goes to. A row is one button that opens the name.
const tickers = (container: HTMLElement) =>
  [...container.querySelectorAll('li > button')].map((button) => `/tickers/${button.querySelector('.truncate')!.textContent}`);
const gradients = () => document.querySelectorAll('[class*="lyra-brand-gradient"]').length;

describe('the sizes ticked at setup', () => {
  const cheap = SIGNALS.map((signal) => ({ ...signal, close: signal.symbol === 'BBB' ? 4.99 : 50 }));

  it('lists shares under US$5 first and marks them, for someone who ticked penny', () => {
    window.localStorage.setItem('lyra.preferences.v1', JSON.stringify({ capTiers: ['penny'] }));
    const { container } = draw({ signals: cheap });
    expect(tickers(container).slice(0, 2)).toEqual(['/tickers/BBB', '/tickers/HHH']);
    expect(screen.getAllByText('Under US$5')).toHaveLength(1);
  });

  it('stays in score order, unmarked and with no size choice, for everyone else', () => {
    const { container } = draw({ signals: cheap });
    expect(tickers(container)[0]).toBe('/tickers/HHH');
    expect(screen.queryByText('Under US$5')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Filter and sort' }));
    expect(screen.queryByText('My sizes first')).toBeNull();
  });
});

describe('coming back to the list', () => {
  const chip = (name: string) => within(screen.getByRole('group', { name: 'Which names' })).getByRole('button', { name });
  const kept = (sort: string) => ({ radarList: { show: 'all', only: 'any', prime: false, setupsFromHome: false, sort, band: null, all: true } });

  it('keeps the filter and the sort on the list\'s own history entry, and a list drawn on that entry starts as it was left', async () => {
    const first = draw();
    fireEvent.click(chip('Strong'));
    fireEvent.click(screen.getByRole('button', { name: 'Filter and sort' }));
    const sheet = screen.getByRole('dialog', { name: 'Filter and sort' });
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Ticker, A to Z' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Show 2 names' }));
    await waitFor(() => expect(window.history.state).toMatchObject({ radarList: { show: 'strong', sort: 'ticker' } }));
    expect(window.location.search).toBe('');

    // Another page, then Back: the page is drawn afresh on the entry the list left.
    first.unmount();
    const { container } = draw();
    await waitFor(() => expect(tickers(container)).toEqual(['/tickers/GGG', '/tickers/HHH']));
    expect(chip('Strong').getAttribute('aria-pressed')).toBe('true');
  });

  it('writes the choices back when a refresh of the page drops them from the entry', async () => {
    const view = draw();
    fireEvent.click(chip('Strong'));
    await waitFor(() => expect(window.history.state).toMatchObject({ radarList: { show: 'strong' } }));
    // A refresh writes the entry afresh, without what the list kept on it, and the same rows arrive again.
    window.history.replaceState({ refreshed: true }, '', '/radar');
    view.rerender(list({ signals: [...SIGNALS] }));
    await waitFor(() => expect(window.history.state).toMatchObject({ refreshed: true, radarList: { show: 'strong' } }));
    expect(chip('Strong').getAttribute('aria-pressed')).toBe('true');
  });

  it('starts from its own choices on an entry that carries none', async () => {
    const { container } = draw();
    await waitFor(() => expect(window.history.state).toMatchObject({ radarList: { show: 'all', sort: 'score' } }));
    expect(tickers(container)[0]).toBe('/tickers/HHH');
    expect(chip('All').getAttribute('aria-pressed')).toBe('true');
  });

  it('keeps the sort a reader who ticked penny had chosen, and still lists their sizes first on a first visit', async () => {
    const cheap = SIGNALS.map((signal) => ({ ...signal, close: signal.symbol === 'BBB' ? 4.99 : 50 }));
    window.localStorage.setItem('lyra.preferences.v1', JSON.stringify({ capTiers: ['penny'] }));
    window.history.replaceState(kept('ticker'), '', '/radar');
    const back = draw({ signals: cheap });
    await waitFor(() => expect(tickers(back.container).slice(0, 2)).toEqual(['/tickers/AAA', '/tickers/BBB']));
    back.unmount();

    window.history.replaceState(null, '', '/radar');
    const fresh = draw({ signals: cheap });
    await waitFor(() => expect(tickers(fresh.container)[0]).toBe('/tickers/BBB'));
  });

  it('lists names level on the chosen sort in the same order, however the scan listed them', () => {
    const level = [row('ZZZ', 70, 'watchlist_setup'), row('MMM', 70, 'watchlist_setup'), row('AAA', 70, 'watchlist_setup'), row('TOP', 90, 'strong_setup')];
    const order = ['/tickers/TOP', '/tickers/AAA', '/tickers/MMM', '/tickers/ZZZ'];
    const one = draw({ signals: level });
    expect(tickers(one.container)).toEqual(order);
    one.unmount();
    window.history.replaceState(null, '', '/radar');
    expect(tickers(draw({ signals: [...level].reverse() }).container)).toEqual(order);
  });
});

describe("Today's scan, drawn to its render", () => {
  it('opens on the six best scores, each row opening its name, and Show all lists the rest', () => {
    const { container } = draw();
    expect(screen.getByRole('heading', { level: 1, name: "Today's scan" })).toBeTruthy();
    expect(screen.getByText('Every scanned name, by score')).toBeTruthy();
    expect(screen.getByText('Scanned today')).toBeTruthy();
    expect(screen.getByText('2 strong · 1 forming')).toBeTruthy();
    expect(tickers(container)).toEqual(['/tickers/HHH', '/tickers/GGG', '/tickers/FFF', '/tickers/EEE', '/tickers/DDD', '/tickers/CCC']);
    // Company and group share the second line; a name with no group shows its company alone.
    expect(screen.getByText('HHH Inc · Semiconductors')).toBeTruthy();
    expect(screen.getByText('GGG Inc')).toBeTruthy();
    expect(container.textContent).toContain('Prices: Yahoo Finance, scanned');
    // The render's own words and How it works, with no disclaimer in the line: the footer carries it.
    const source = screen.getByRole('link', { name: 'How it works' }).closest('p');
    expect(source?.textContent).toMatch(/^Prices: Yahoo Finance, scanned .+ · How it works$/);
    expect(gradients()).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Show all 8' }));
    expect(tickers(container)).toHaveLength(8);
    expect(screen.queryByRole('button', { name: /^Show all/ })).toBeNull();
  });

  it('keeps the engine tags and the reader lists apart, and says so when nothing matches', () => {
    const { container } = draw();
    const chips = screen.getByRole('group', { name: 'Which names' });
    // The render's five chips; Prime setups is in the sheet (see the Show only test).
    expect(within(chips).getAllByRole('button').map((chip) => chip.textContent)).toEqual(['All', 'Strong', 'Forming', 'Your list', 'Portfolio']);

    fireEvent.click(within(chips).getByRole('button', { name: 'Forming' }));
    expect(tickers(container)).toEqual(['/tickers/FFF']);
    fireEvent.click(within(chips).getByRole('button', { name: 'Your list' }));
    expect(tickers(container)).toEqual(['/tickers/EEE']);

    fireEvent.click(within(chips).getByRole('button', { name: 'Portfolio' }));
    expect(tickers(container)).toEqual([]);
    expect(screen.getByText('No names match')).toBeTruthy();
    expect(screen.getByText("Nothing in your portfolio is in today's scan.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 8' }));
    expect(tickers(container)).toHaveLength(8);
    expect(within(chips).getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('filters and sorts in one sheet, where Show is the one gradient button', () => {
    const { container } = draw();
    fireEvent.click(screen.getByRole('button', { name: 'Filter and sort' }));
    const sheet = screen.getByRole('dialog', { name: 'Filter and sort' });
    expect(within(sheet).getAllByRole('button').filter((button) => button.closest('[role="group"]')?.getAttribute('aria-label') === 'Show only').map((chip) => chip.textContent)).toEqual([
      'Any', 'Selling has eased', 'Momentum turning up', 'Near its 60-day low', 'Above its 200-day average', 'Score up 8 or more', 'Weakening',
    ]);
    // Prime setups is its own on/off beside them, not a seventh choice.
    expect(within(sheet).getByRole('switch', { name: 'Prime setups' })).toBeTruthy();

    fireEvent.click(within(sheet).getByRole('button', { name: 'Weakening' }));
    expect(gradients()).toBe(1);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Show 2 names' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(tickers(container)).toEqual(['/tickers/CCC', '/tickers/AAA']);

    fireEvent.click(screen.getByRole('button', { name: 'Filter and sort' }));
    const again = screen.getByRole('dialog', { name: 'Filter and sort' });
    fireEvent.click(within(again).getByRole('button', { name: 'Score up 8 or more' }));
    fireEvent.click(within(again).getByRole('radio', { name: 'Ticker, A to Z' }));
    fireEvent.click(within(again).getByRole('button', { name: 'Show 2 names' }));
    // Up 8 counts a rise of exactly 8; the list is in ticker order.
    expect(tickers(container)).toEqual(['/tickers/DDD', '/tickers/FFF']);
  });

  it('lists the prime and closing-in names under Prime setups in the sheet, and says when there are none', () => {
    const setups = [...setupSymbols(SIGNALS)].map((symbol) => `/tickers/${symbol}`);
    expect(setups.length).toBeGreaterThan(0);
    const { container } = draw();
    fireEvent.click(screen.getByRole('button', { name: 'Filter and sort' }));
    const sheet = screen.getByRole('dialog', { name: 'Filter and sort' });
    fireEvent.click(within(sheet).getByRole('switch', { name: 'Prime setups' }));
    fireEvent.click(within(sheet).getByRole('button', { name: /^Show \d+ names?$/ }));
    expect(tickers(container)).toHaveLength(setups.length);
    expect(new Set(tickers(container))).toEqual(new Set(setups));
    // Picked in the sheet, not opened from Home: no "from Home" line.
    expect(container.querySelector('[data-setups-note]')).toBeNull();
    cleanup();
    // The quiet scan below is a first visit, not a return to the list above with Prime setups still on.
    window.history.replaceState(null, '', '/radar');

    // Nothing rising, no engine setup: no name is prime or closing in.
    const quiet = SIGNALS.map((signal) => ({ ...signal, status: 'no_signal' as const, scoreDelta: 0, rsiDelta: -1, volumeRatio: 0.5 }));
    expect(setupSymbols(quiet).size).toBe(0);
    const none = draw({ signals: quiet });
    fireEvent.click(screen.getByRole('button', { name: 'Filter and sort' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Filter and sort' })).getByRole('switch', { name: 'Prime setups' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Filter and sort' })).getByRole('button', { name: 'Show 0 names' }));
    expect(tickers(none.container)).toEqual([]);
    expect(screen.getByText("No name in today's scan is prime or closing in.")).toBeTruthy();
  });

  it('opened from Home on Prime setups, says so, and Show every name clears it', () => {
    const count = setupSymbols(SIGNALS).size;
    const { container } = draw({ initialShow: 'setups' });
    expect(container.querySelector('[data-setups-note]')?.textContent).toContain(`Prime setups, from Home: ${count} ${count === 1 ? 'name' : 'names'}`);
    expect(tickers(container)).toHaveLength(count);
    fireEvent.click(screen.getByRole('button', { name: 'Show every name' }));
    expect(container.querySelector('[data-setups-note]')).toBeNull();
    expect(tickers(container)).toHaveLength(8);
  });

  it('stacks Prime setups with every Show only choice and with Which names, and Show every name turns it off', () => {
    const setups = setupSymbols(SIGNALS);
    const turnOn = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Filter and sort' }));
      const sheet = screen.getByRole('dialog', { name: 'Filter and sort' });
      fireEvent.click(within(sheet).getByRole('switch', { name: 'Prime setups' }));
      return sheet;
    };
    const { container } = draw();
    const sheet = turnOn();
    // With Selling has eased: only prime names that are also in the 35-50 band.
    fireEvent.click(within(sheet).getByRole('button', { name: 'Selling has eased' }));
    fireEvent.click(within(sheet).getByRole('button', { name: /^Show \d+ names?$/ }));
    const eased = SIGNALS.filter((signal) => setups.has(signal.symbol) && signal.rsi >= 35 && signal.rsi <= 50).map((signal) => `/tickers/${signal.symbol}`);
    expect(new Set(tickers(container))).toEqual(new Set(eased));
    expect(tickers(container).length).toBeLessThan(setups.size);
    // And with Strong: only prime names that are strong too.
    fireEvent.click(within(screen.getByRole('group', { name: 'Which names' })).getByRole('button', { name: 'Strong' }));
    expect(tickers(container).every((href) => SIGNALS.find((signal) => `/tickers/${signal.symbol}` === href)?.status === 'strong_setup' && setups.has(href?.split('/').pop() ?? ''))).toBe(true);
    // Turned off again in the sheet, the choices stand alone.
    fireEvent.click(screen.getByRole('button', { name: 'Filter and sort' }));
    const again = screen.getByRole('dialog', { name: 'Filter and sort' });
    fireEvent.click(within(again).getByRole('switch', { name: 'Prime setups' }));
    fireEvent.click(within(again).getByRole('button', { name: /^Show \d+ names?$/ }));
    expect(tickers(container).length).toBeGreaterThanOrEqual(eased.length);
  });

  it('leaves a name the scan has no reading for out of that choice, and lists it last by its low', () => {
    // NEW has 40 bars: the scan scores it, with no 60-bar low and no 200-bar average yet.
    const { container } = draw({
      signals: [
        row('NEW', 90, 'strong_setup', { distanceFromLow: Number.NaN, priceVsSma200: Number.NaN }),
        row('FAR', 80, 'strong_setup', { distanceFromLow: 30, priceVsSma200: 0 }),
        row('NEAR', 70, 'watchlist_setup', { distanceFromLow: 4, priceVsSma200: -3 }),
      ],
    });
    const sheet = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Filter and sort' }));
      return within(screen.getByRole('dialog', { name: 'Filter and sort' }));
    };
    // Level with the average counts as above it; no average does not.
    let open = sheet();
    fireEvent.click(open.getByRole('button', { name: 'Above its 200-day average' }));
    fireEvent.click(open.getByRole('button', { name: 'Show 1 name' }));
    expect(tickers(container)).toEqual(['/tickers/FAR']);

    open = sheet();
    fireEvent.click(open.getByRole('button', { name: 'Near its 60-day low' }));
    fireEvent.click(open.getByRole('button', { name: 'Show 1 name' }));
    expect(tickers(container)).toEqual(['/tickers/NEAR']);

    open = sheet();
    fireEvent.click(open.getByRole('button', { name: 'Any' }));
    fireEvent.click(open.getByRole('radio', { name: 'Closest to its low' }));
    fireEvent.click(open.getByRole('button', { name: 'Show 3 names' }));
    expect(tickers(container)).toEqual(['/tickers/NEAR', '/tickers/FAR', '/tickers/NEW']);
  });

  it("keeps Selling has eased to the engine's 35-50 reset band, both ends in", () => {
    const { container } = draw({
      signals: [
        row('LOW', 90, 'strong_setup', { rsi: 34.9 }),
        row('EDGE', 80, 'strong_setup', { rsi: 35 }),
        row('MID', 70, 'watchlist_setup', { rsi: 44 }),
        row('TOP', 60, 'no_signal', { rsi: 50 }),
        row('HOT', 50, 'no_signal', { rsi: 50.1 }),
      ],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Filter and sort' }));
    const sheet = screen.getByRole('dialog', { name: 'Filter and sort' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Selling has eased' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Show 3 names' }));
    expect(tickers(container)).toEqual(['/tickers/EDGE', '/tickers/MID', '/tickers/TOP']);
  });

  it('marks built-in examples once, with no scan count and no price source', () => {
    const { container } = draw({ signals: SIGNALS.map((signal) => ({ ...signal, sample: true })), readAt: null, readToday: false });
    expect(screen.getByText('Sample data')).toBeTruthy();
    expect(screen.getByText('No live scan is connected.')).toBeTruthy();
    expect(screen.queryByText('Scanned today')).toBeNull();
    expect(container.textContent).not.toContain('Yahoo Finance');
    expect(container.querySelectorAll('[data-mark="sample"]')).toHaveLength(0);
  });

  it('badges a single example row inside a live list', () => {
    const { container } = draw({ signals: SIGNALS.map((signal) => (signal.symbol === 'GGG' ? { ...signal, sample: true } : signal)) });
    expect(screen.queryByText('Sample data')).toBeNull();
    expect(container.querySelectorAll('[data-mark="sample"]')).toHaveLength(1);
  });

  it('says a failed read under the heading, draws nothing in its place, and Try again reloads', () => {
    const { container } = draw({ signals: [], unavailable: true, readAt: null, readToday: false });
    expect(screen.getByRole('heading', { level: 1, name: "Today's scan" })).toBeTruthy();
    expect(screen.getByText('Data unavailable')).toBeTruthy();
    expect(screen.getByText("Lyra could not read today's scan.")).toBeTruthy();
    expect(tickers(container)).toEqual([]);
    expect(screen.queryByText('No names match')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe('the day over the count', () => {
  const at = (days: Array<string | undefined>) => SIGNALS.map((signal, index) => ({ ...signal, scoredDay: days[index % days.length] }));

  it('names the close the scores are from, however late the prices were read, and calls that time a read', () => {
    const { container } = draw({ signals: at(['2026-12-11']) });
    expect(screen.getByText('Scored at the Fri 11 Dec close')).toBeTruthy();
    expect(screen.queryByText('Scanned today')).toBeNull();
    expect(container.textContent).toContain('Prices: Yahoo Finance, read');
  });

  it('claims no one day when the names closed on different days', () => {
    draw({ signals: at(['2026-12-11', '2026-12-10']) });
    expect(screen.getByText("Scored at each name's last close")).toBeTruthy();
  });

  it('keeps the scan time where a row does not know its close', () => {
    draw({ signals: at(['2026-12-11', undefined]), readToday: false });
    expect(screen.getByText('Last scan')).toBeTruthy();
  });
});

describe('Up the list', () => {
  const row = () => screen.queryByText('Up the list');

  it('is one tap from the list in score order, and only where there are daily scores', async () => {
    const { rerender } = draw();
    expect(row()).toBeNull();
    await act(async () => rerender(list({ topEight: Promise.resolve(null) })));
    expect(row()).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Filter and sort' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Ticker, A to Z' }));
    expect(row()).toBeNull();
  });
});
