// @vitest-environment jsdom
/** Today's scan on its List and Dots switch (chart-scatter-v3.html). */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RadarList } from '@/components/radar/RadarList';
import { demoDashboardData } from '@/lib/demo-data';
import type { StockDots } from '@/lib/market/dot-plot';
import type { ScanListRow } from '@/lib/market/scan-list';
import { stockDots } from '@/lib/market/stock-dots';
import type { SignalRow } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => '/radar',
  useSearchParams: () => new URLSearchParams(),
}));

const ON: Array<[string, number, number]> = [['MU', 44, 19], ['MRK', 26, 13], ['JNJ', 17, 20], ['AXP', 15, 25], ['JPM', 7, 16], ['KO', 3, 23], ['CAT', 23, 29], ['NVDA', 21, 46], ['LLY', 38, 51], ['ORCL', -19, 38], ['NOW', -11, 64], ['META', -12, 27]];
const names: Array<[string, number | null, number | null | 'loss']> = [...ON, ['PLTR', 34, 412], ['INTC', 18, 'loss'], ['TSM', 10, null]];
const rows = names.map(([symbol, threeMonthMove, cost]) =>
  ({ symbol, threeMonthMove, ...(cost === 'loss' ? { lostPerShare: 0.37 } : {}), pricePerDollarOfProfit: typeof cost === 'number' ? { value: cost } : { value: null, reason: cost ?? 'foreign_accounts' } }) as unknown as ScanListRow);
const signals = names.map(([symbol]): SignalRow => ({ ...demoDashboardData.signals[0], symbol, companyName: `${symbol} Inc`, close: symbol === 'PLTR' ? 181.5 : 100, score: 50, status: 'no_signal', sample: false, lastUpdated: '2026-12-23T21:05:00Z' }));
const SIZE = { width: 277, height: 260 };

const draw = async (scan: StockDots | null = stockDots(rows), props: Partial<Parameters<typeof RadarList>[0]> = {}) => {
  // One promise for the life of the page, as the server gives it.
  const dots = { scan: Promise.resolve(scan), sub: '15 US names · Wed 23 Dec', source: 'Prices: Yahoo Finance, Wed close' };
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(<RadarList signals={signals} dots={dots} groups={{}} portfolioSymbols={['NVDA']} watchlistSymbols={[]} solo={false} readAt="2026-12-23T21:05:00Z" readToday {...props} />);
  });
  return view;
};
const toDots = () => fireEvent.click(screen.getByRole('radio', { name: 'Dots' }));
const plotButton = () => screen.getByRole('button', { name: /names as dots/ });
const strip = (name: string) => within(screen.getByRole('group', { name }));
const chosen = () => document.querySelector('[data-picked]')!;
const text = () => document.body.textContent ?? '';
const pressAt = (symbol: string, off = 0) => {
  const dot = document.querySelector<HTMLElement>(`[data-dot="${symbol}"]`)!;
  fireEvent.click(plotButton(), { clientX: (parseFloat(dot.style.left) / 100) * SIZE.width + off, clientY: (parseFloat(dot.style.top) / 100) * SIZE.height });
};

beforeEach(() => {
  installMemoryStorage();
  window.history.replaceState(null, '', '/radar');
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 0, bottom: 0, x: 0, y: 0, ...SIZE, toJSON: () => ({}) });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('as dots', () => {
  it('counts the corner out of the whole scan, and names both measures and the middle', async () => {
    await draw();
    toDots();
    expect(text()).toContain('Rose, and cost less than most');
    expect(text()).toContain('6 of 15');
    expect(text()).toContain('in the shaded corner');
    expect(text()).toContain('Move over 3 months');
    expect(text()).toContain('US$ paid for each $1 of yearly profit');
    expect(text()).toContain('Middle name, $27');
    expect(text()).toContain('15 US names · Wed 23 Dec');
    expect(document.querySelectorAll('[data-dot]')).toHaveLength(12);
    expect(document.querySelector('[data-corner]')).toBeTruthy();
  });

  it('opens with the corner\'s largest rise, and a press near another dot changes to it', async () => {
    await draw();
    toDots();
    expect(chosen().textContent).toContain('+44% in 3 months · $19 per $1 of profit');
    pressAt('ORCL', 9);
    expect(chosen().getAttribute('data-picked')).toBe('ORCL');
    expect(chosen().textContent).toContain('-19% in 3 months · $38 per $1 of profit');
    expect(within(chosen() as HTMLElement).getByRole('link', { name: 'Open ORCL' }).getAttribute('href')).toBe('/tickers/ORCL');
  });

  it('goes from name to name with the arrow keys, cheapest to dearest and round again', async () => {
    await draw();
    toDots();
    pressAt('NOW');
    fireEvent.keyDown(plotButton(), { key: 'ArrowRight' });
    expect(chosen().getAttribute('data-picked')).toBe('MRK');
    fireEvent.keyDown(plotButton(), { key: 'ArrowRight' });
    expect(chosen().getAttribute('data-picked')).toBe('JPM');
    fireEvent.keyDown(plotButton(), { key: 'ArrowLeft' });
    expect(chosen().getAttribute('data-picked')).toBe('MRK');
  });

  it('moves one name for a held arrow key, not one for every repeat', async () => {
    await draw();
    toDots();
    pressAt('NOW');
    const written = vi.spyOn(window.history, 'replaceState');
    fireEvent.keyDown(plotButton(), { key: 'ArrowRight' });
    for (let i = 0; i < 150; i += 1) fireEvent.keyDown(plotButton(), { key: 'ArrowRight', repeat: true });
    expect(chosen().getAttribute('data-picked')).toBe('MRK');
    expect(written.mock.calls.length).toBeLessThan(5);
  });

  it('says why the name it opens on is not drawn, when the largest rise is past the top', async () => {
    // Enough names that one far move is left off rather than squashing the rest.
    const filler = Array.from({ length: 12 }, (_, i) => ({ ...rows[0]!, symbol: `F${String.fromCharCode(65 + i)}`, threeMonthMove: i, pricePerDollarOfProfit: { value: 20 + i } }) as unknown as ScanListRow);
    const moon = { ...rows[0]!, symbol: 'MOON', threeMonthMove: 900, pricePerDollarOfProfit: { value: 12 } } as unknown as ScanListRow;
    await draw(stockDots([...rows, ...filler, moon]));
    toDots();
    expect(chosen().getAttribute('data-picked')).toBe('MOON');
    expect(text()).toContain('1 name rose past the top of the chart');
    expect(chosen().textContent).toContain('Its price moved up further than the chart shows.');
    fireEvent.click(screen.getByRole('radio', { name: 'List' }));
    expect(document.querySelector('[data-scan-names]')!.textContent).toContain('3 off the chart, 1 also listed above');
  });

  it('gives the real figure of a name off the chart, and of one with no profit', async () => {
    await draw();
    toDots();
    expect(strip('Off the chart').getByText('Over $70')).toBeTruthy();
    fireEvent.click(strip('Off the chart').getAllByRole('button', { name: 'PLTR' })[0]!);
    expect(chosen().textContent).toContain('+34% in 3 months · $412 per $1 of profit');
    expect(chosen().textContent).toContain('It made US$0.44 a share over the past year.');
    fireEvent.click(strip('No profit').getAllByRole('button', { name: 'INTC' })[0]!);
    expect(chosen().textContent).toContain('+18% in 3 months · lost US$0.37 a share');
    expect(chosen().textContent).toContain('It lost money over the past year.');
  });

  it('counts the names it cannot draw, and lists each with why', async () => {
    await draw();
    toDots();
    fireEvent.click(screen.getByRole('button', { name: /^1 name not drawn: a figure is missing/ }));
    expect(screen.getByRole('radio', { name: 'List' }).getAttribute('aria-checked')).toBe('true');
    const open = document.querySelector('details[open]')!;
    expect(open.textContent).toContain('1 with a figure missing');
    expect(open.textContent).toContain('TSM');
    expect(open.textContent).toContain('files as a foreign company');
    expect(document.activeElement).toBe(open.querySelector('summary'));
  });

  it('draws no middle and no corner for a few names, and says so', async () => {
    await draw(stockDots(rows.slice(0, 3)));
    toDots();
    expect(text()).toContain('3 of 3');
    expect(text()).toContain('Too few to say what most cost');
    expect(text()).not.toContain('Middle name');
    expect(document.querySelector('[data-corner]')).toBeNull();
  });

  it('is no button with one name, which is open already, and a button again once another is', async () => {
    const [mu] = rows;
    const loss = rows.find((row) => row.symbol === 'INTC')!;
    await draw(stockDots([mu!, loss]));
    toDots();
    expect(document.querySelectorAll('[data-dot]')).toHaveLength(1);
    expect(chosen().getAttribute('data-picked')).toBe('MU');
    expect(document.querySelector('[data-dot-plot] button')).toBeNull();
    fireEvent.click(strip('No profit').getAllByRole('button', { name: 'INTC' })[0]!);
    expect(chosen().getAttribute('data-picked')).toBe('INTC');
    fireEvent.click(screen.getByRole('button', { name: 'Choose MU, the one name on the chart' }));
    expect(chosen().getAttribute('data-picked')).toBe('MU');
    expect(document.querySelector('[data-dot-plot] button')).toBeNull();
  });

  it('says it did not load, with nothing in its place, and keeps the scored list', async () => {
    await draw(null);
    expect(screen.getByText('The three-month moves and profits did not load.')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Which names' })).toBeTruthy();
    toDots();
    expect(text()).toContain('The dots did not load.');
    expect(document.querySelector('[data-dot]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('is grey while it is read, with the scored list already there', async () => {
    await act(async () => {
      render(<RadarList signals={signals} dots={{ scan: new Promise(() => {}), sub: '', source: '' }} groups={{}} portfolioSymbols={[]} watchlistSymbols={[]} solo={false} readAt={null} readToday />);
    });
    expect(screen.getByText('Reading the scan')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Filter and sort' })).toBeTruthy();
  });
});

describe('as a list', () => {
  it('has every name the dots have, with both measures', async () => {
    await draw();
    const list = document.querySelector<HTMLElement>('[data-scan-names]')!;
    expect(list.textContent).toContain('Rose, and cost less than most: 6');
    fireEvent.click(within(list).getByRole('button', { name: '2 more' }));
    const links = [...list.querySelectorAll('a[href^="/tickers/"]')].map((link) => link.getAttribute('href')!.slice(9));
    expect(links.sort()).toEqual(names.map(([symbol]) => symbol).sort());
  });

  it('says where the profits are from, as the dots do', async () => {
    await draw();
    expect(document.body.textContent).toContain('Profit: SEC filings, last 12 months');
  });

  it('keeps the scored list with its choices under it', async () => {
    await draw();
    expect(screen.getByRole('group', { name: 'Which names' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Filter and sort' })).toBeTruthy();
  });

  it('puts only the switch over the names Home sent the reader to', async () => {
    await draw(stockDots(rows), { initialShow: 'setups' });
    expect(screen.getByRole('radio', { name: 'Dots' })).toBeTruthy();
    expect(document.querySelector('[data-scan-names]')).toBeNull();
  });
});

it('comes back from a stock\'s page to the dots, with the same one pressed', async () => {
  const first = await draw();
  toDots();
  pressAt('LLY');
  await waitFor(() => expect(window.history.state).toMatchObject({ radarList: { view: 'dots', dot: 'LLY' } }));
  first.unmount();
  await draw();
  await waitFor(() => expect(chosen().getAttribute('data-picked')).toBe('LLY'));
});

it('has no switch where Lyra\'s own scan is not running', async () => {
  await draw(null, { dots: undefined });
  expect(screen.queryByRole('radio', { name: 'Dots' })).toBeNull();
  expect(text()).toContain('Every scanned name, by score');
});
