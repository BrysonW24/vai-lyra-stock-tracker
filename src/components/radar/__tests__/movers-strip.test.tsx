// @vitest-environment jsdom
/** The Movers strip on Today's scan (kit-charts-lyra-draw-1-v3.html): the counts, each dot's side and place, and the reader's names. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MoversStrip } from '@/components/radar/MoversStrip';
import { RadarList } from '@/components/radar/RadarList';
import { demoDashboardData } from '@/lib/demo-data';
import { moversStrip, moversWords, ownLabels, pastWords } from '@/lib/market/movers';
import type { SignalRow } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => '/radar',
  useSearchParams: () => new URLSearchParams(),
}));

const row = (symbol: string, move: number, extra: Partial<SignalRow> = {}): SignalRow => ({
  ...demoDashboardData.signals[0]!, symbol, companyName: `${symbol} Inc`, close: 100, score: 50, status: 'no_signal', sample: false,
  priceChange1d: move, priceDay: '2026-12-23', priceFinal: true, scoredOn: 'daily', scoredDay: '2026-12-23', lastUpdated: '2026-12-23T21:05:00Z', ...extra,
});
/** Twenty names: twelve up, six down, one flat, one not read. */
const MOVES: Array<[string, number]> = [
  ['AA', 0.05], ['AB', 0.3], ['AC', 0.3], ['AD', 0.3], ['AE', 0.9], ['AF', 1.1], ['AG', 1.6], ['AH', 1.8], ['AI', 2.2], ['AJ', 2.6], ['NVDA', 3.1], ['AL', 5.4],
  ['BA', -0.05], ['BB', -0.4], ['BC', -0.9], ['BD', -1.5], ['AMD', -2.3], ['BF', -4], ['FLAT', 0.04], ['TOP', 1],
];
const SCAN = [...MOVES.map(([symbol, move]) => row(symbol, move)), row('GONE', Number.NaN)];
const none = new Set<string>();
const dot = (symbol: string) => document.querySelector<HTMLElement>(`[data-mover="${symbol}"]`)!;
const more = () => fireEvent.click(screen.getByRole('button', { name: 'More about the Movers strip' }));
const page = (props: Partial<Parameters<typeof RadarList>[0]> = {}) => (
  <RadarList signals={SCAN} groups={{}} portfolioSymbols={['NVDA']} watchlistSymbols={['AMD']} solo={false} readAt="2026-12-23T21:05:00Z" readToday {...props} />
);

beforeEach(() => {
  installMemoryStorage();
  window.history.replaceState(null, '', '/radar');
});
afterEach(cleanup);

describe('the places', () => {
  it('counts every name once, and says which were not read', () => {
    const strip = moversStrip(SCAN, none)!;
    expect(strip).toMatchObject({ total: 21, up: 13, down: 6, flat: 1, unread: 1, end: 6, past: [] });
    expect(strip.dots).toHaveLength(20);
    expect(strip.dots.some(({ symbol }) => symbol === 'GONE')).toBe(false);
  });

  it('puts a rise right of nought and a fall left of it, however small, and only a flat name on it', () => {
    for (const { side, left } of moversStrip(SCAN, none)!.dots) {
      if (side === 'up') expect(left).toBeGreaterThan(50);
      else if (side === 'down') expect(left).toBeLessThan(50);
      else expect(left).toBe(50);
    }
  });

  it('stacks equal moves, with no two dots in one place', () => {
    const { dots, tallest } = moversStrip(SCAN, none)!;
    expect(new Set(dots.map(({ left, up }) => `${left} ${up}`)).size).toBe(dots.length);
    const same = dots.filter(({ symbol }) => ['AB', 'AC', 'AD'].includes(symbol));
    expect(new Set(same.map(({ left }) => left)).size).toBe(1);
    expect(tallest).toBe(4); // the three, and AA beside nought
  });

  it('gives the middle move', () => {
    const upTo = (count: number) => Array.from({ length: count }, (_, index) => row(`N${index}`, index + 1));
    expect(moversStrip(upTo(20), none)!.middle).toBe(10.5);
    expect(moversStrip(upTo(21), none)!.middle).toBe(11);
  });

  it('keeps the scale when one name runs away, and says its move in words', () => {
    const strip = moversStrip([...SCAN, row('SMCI', 28.1), row('MORE', 1), row('EVEN', 1)], none)!;
    expect(strip.end).toBe(6);
    expect(strip.dots.find(({ symbol }) => symbol === 'SMCI')!.left).toBe(100);
    expect(pastWords(strip.past)).toBe('SMCI +28.1% is past the end, so its dot is at the edge.');
    expect(pastWords(['A', 'B', 'C', 'D'].map((symbol) => ({ symbol, move: -30 })))).toBe('A -30.0%, B -30.0%, C -30.0% and 1 more are past the ends, so their dots are at the edge.');
  });

  it('is not drawn for under twenty names, nor for made-up ones', () => {
    expect(moversStrip(SCAN.slice(0, 19), none)).toBeNull();
    expect(moversStrip(SCAN.map((signal) => ({ ...signal, sample: true })), none)).toBeNull();
  });

  it('says the moves could not be read when enough names were scanned and too few moves came back', () => {
    const unread = MOVES.map(([symbol], at) => row(symbol, at < 5 ? 1 : Number.NaN));
    render(<MoversStrip signals={unread} own={none} waits={false} />);
    expect(screen.getByRole('status').textContent).toBe("The day's moves could not be read for enough names to draw it.");
    expect(document.querySelector('[data-movers]')).toBeNull();
    cleanup();
    // Too few names scanned is not a failed read: nothing is drawn and nothing is said.
    const { container } = render(<MoversStrip signals={unread.slice(0, 10)} own={none} waits={false} />);
    expect(container.innerHTML).toBe('');
  });

  it('names a day only when every price is from it', () => {
    expect(moversWords(SCAN)).toEqual({ day: 'Wed 23 Dec close', source: 'Prices: Yahoo Finance, Wed close' });
    expect(moversWords(SCAN.map((signal) => ({ ...signal, priceFinal: false }))).day).toBe('Wed 23 Dec, session open');
    expect(moversWords([...SCAN, row('BHP.AX', 1, { priceDay: '2026-12-24' })])).toEqual({ day: "each name's last session", source: "Prices: Yahoo Finance, each name's last price" });
  });
});

describe('the names written over the dots', () => {
  it('never lets two touch, and leaves out what does not fit', () => {
    const own = new Set(MOVES.map(([symbol]) => symbol));
    const labels = ownLabels(moversStrip(SCAN, own)!.dots, own);
    expect(labels.length).toBeGreaterThan(3);
    expect(labels.length).toBeLessThan(own.size);
    expect(labels[0]!.symbol).toBe('AL'); // the largest move has first call on a place
    for (const row of [0, 1]) {
      const spans = labels.filter((label) => label.row === row).map(({ symbol, left, from }) => {
        const wide = symbol.length * 10;
        const x = (left / 100) * 236;
        const start = from === 'start' ? x : from === 'end' ? x - wide : x - wide / 2;
        return [start, start + wide] as const;
      }).sort((a, b) => a[0] - b[0]);
      spans.forEach(([start], index) => { if (index) expect(start).toBeGreaterThan(spans[index - 1]![1]); });
      for (const [start, stop] of spans) { expect(start).toBeGreaterThanOrEqual(0); expect(stop).toBeLessThanOrEqual(236); }
    }
  });
});

describe('on Today\'s scan', () => {
  it('leads with the counts, the middle move, the day and the source', () => {
    render(page());
    const card = within(screen.getByRole('region', { name: 'Movers strip' }));
    // Non-breaking spaces keep each count with its word where the line has to break.
    expect(card.getByText('13 up · 6 down').textContent).toBe('13\u00a0up\u00a0· 6\u00a0down');
    expect(card.getByText("Each dot is one of the 21 names Lyra scans, placed by its day's move. 1 did not move · 1 name not read.")).toBeTruthy();
    expect(card.getByText('Median +0.3%')).toBeTruthy();
    expect(card.getByText(/Wed 23 Dec close$/)).toBeTruthy();
    expect(card.getByText('Prices: Yahoo Finance, Wed close')).toBeTruthy();
    expect(card.getByRole('img', { name: '13 names rose, 6 fell and 1 did not move. The middle move was +0.3%.' })).toBeTruthy();
  });

  it('starts slim, with the counts, the day, the source and the dots, and keeps the rest one tap down', () => {
    render(page());
    const shows = (words: string) => screen.getByText(words).closest('[hidden]') === null;
    const rest = ['Median +0.3%', 'Prices: Yahoo Finance, Wed close'];
    expect(['Wed 23 Dec close', '13 up · 6 down', 'Yahoo'].every(shows)).toBe(true);
    expect(screen.getByRole('img', { name: /13 names rose/ })).toBeTruthy();
    expect(rest.some(shows)).toBe(false);
    expect(screen.queryByRole('list', { name: 'Your names' })).toBeNull();
    more();
    expect(rest.every(shows)).toBe(true);
    expect(screen.getByRole('list', { name: 'Your names' })).toBeTruthy();
    more();
    expect(rest.some(shows)).toBe(false);
  });

  it('rings the names held and watched, and gives each its move', () => {
    render(page());
    more();
    expect([...document.querySelectorAll<HTMLElement>('[data-mover][data-own]')].map((one) => one.dataset.mover).sort()).toEqual(['AMD', 'NVDA']);
    const mine = within(screen.getByRole('list', { name: 'Your names' }));
    expect(mine.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['NVDA +3.1%', 'AMD -2.3%']);
  });

  it('lists three and a count when there are many', () => {
    render(page({ portfolioSymbols: ['NVDA', 'AL', 'AJ', 'AI'], watchlistSymbols: ['AMD'] }));
    more();
    expect(within(screen.getByRole('list', { name: 'Your names' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['AL +5.4%', 'NVDA +3.1%', 'AJ +2.6%', 'and 2 more']);
  });

  it('keeps every dot where it was when names saved on this device arrive', async () => {
    const places = () => MOVES.map(([symbol]) => dot(symbol).style.left);
    const first = document.createElement('div');
    first.innerHTML = renderToString(page({ solo: true, portfolioSymbols: [], watchlistSymbols: [] }));
    const before = MOVES.map(([symbol]) => first.querySelector<HTMLElement>(`[data-mover="${symbol}"]`)!.style.left);
    expect(first.querySelector('[data-own]')).toBeNull();
    expect(first.textContent).toContain('Names you hold or watch get a ring.');
    window.localStorage.setItem('lyra.watchlist.items', JSON.stringify([{ symbol: 'AMD', targetSignalScore: 75 }]));
    render(page({ solo: true, portfolioSymbols: [], watchlistSymbols: [] }));
    await waitFor(() => expect(dot('AMD').dataset.own).toBe(''));
    more();
    expect(within(screen.getByRole('list', { name: 'Your names' })).getByRole('listitem').textContent).toBe('AMD -2.3%');
    expect(places()).toEqual(before);
  });

  it('puts no name in an address: the dots and the list are not links', () => {
    render(page());
    expect(screen.getByRole('region', { name: 'Movers strip' }).querySelector('a')).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Movers strip' })).getAllByRole('button')).toHaveLength(1);
  });

  it('gives way to the names a Home card opened the list for, and comes back when that is cleared', () => {
    render(page({ initialShow: 'setups' }));
    expect(screen.queryByRole('region', { name: 'Movers strip' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show every name' }));
    expect(screen.getByRole('region', { name: 'Movers strip' })).toBeTruthy();
  });
});
