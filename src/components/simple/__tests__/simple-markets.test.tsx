// @vitest-environment jsdom
/**
 * Home's Markets card (off by default): a tile for each region. It asks for the stored world board only while the
 * reader has it on, then for the lines; tells loading, nothing stored, could not read and the board apart; says the
 * day its closes are from once; and always draws four tiles over the same hidden ones, so it never changes height.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandLayout } from '@/components/CommandLayout';
import { HEIGHT_TILES, HomeMarkets, LINES_WAIT_MS, marketTiles, sameSpan, SimpleMarkets, tileDay, type RegionLines } from '@/components/simple/SimpleMarkets';
import { HOME_WIDGETS } from '@/lib/command-layout';
import { recordedWorldCard, WORLD_CARD_INDEX_SYMBOLS, type WorldCard, type WorldCardRow } from '@/lib/world/text';
import type { StoredSeries } from '@/lib/world/stored';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const ROWS: WorldCardRow[] = [
  { region: 'asia', label: 'Asia', index: 'Nikkei 225', symbol: '^N225', change: '-3.8%', tone: 'down', trading: false, day: 'Thu 17 Dec close', session: '2026-12-17', since: null },
  { region: 'europe', label: 'Europe', index: 'STOXX 600', symbol: '^STOXX', change: '-0.6%', tone: 'down', trading: false, day: 'Thu 17 Dec close', session: '2026-12-17', since: null },
  { region: 'us', label: 'United States', index: 'S&P 500', symbol: '^GSPC', change: '+0.3%', tone: 'up', trading: false, day: 'Thu 17 Dec close', session: '2026-12-17', since: null },
  { region: 'australia', label: 'Australia', index: 'ASX 200', symbol: '^AXJO', change: '-2.4%', tone: 'down', trading: true, day: 'Fri 18 Dec session', session: '2026-12-18', since: null },
];
const CARD: WorldCard = { asOf: '2026-12-17T21:05:00.000Z', freshUntil: '2026-12-17T21:15:00.000Z', rows: ROWS };
const line = (symbol: string, count = 30, from = '2026-11-05') => ({ symbol, closes: Array.from({ length: count }, (_, i) => 100 + i), from, to: '2026-12-17' });
const LINES: RegionLines = Object.fromEntries(ROWS.map((row) => [row.symbol!, line(row.symbol!)]));
/** Fri 18 Dec 2026, 4pm in Sydney. */
const NOW = Date.parse('2026-12-18T05:00:00Z');

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  // Sun 20 Dec 2026, 4pm in Sydney. Only the clock is held; timers run.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-20T05:00:00Z'));
  installMemoryStorage();
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'America/New_York' } as Intl.ResolvedDateTimeFormatOptions);
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const calls = (address: string) => fetchMock.mock.calls.filter(([url]) => String(url).split('?')[0] === address);
const settle = () => act(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
});
/** The board, then the lines: each address gets its own answer. */
const serve = (board: () => Response, lines: () => Response | Promise<Response> = () => answer({ ok: true, status: 'ok', lines: LINES })) =>
  fetchMock.mockImplementation((url: string) => Promise.resolve(String(url).startsWith('/api/updates/world/lines') ? lines() : board()));
const tiles = () => within(screen.getByRole('list', { name: 'Markets by region' })).getAllByRole('listitem');
const foot = () => document.querySelector('[data-markets-foot]')?.textContent;

describe('Markets on Home', () => {
  it('is off until the reader adds it, and an off card sends no request', async () => {
    expect(HOME_WIDGETS.world.on).toBeUndefined();
    render(<CommandLayout sections={[{ id: 'markets-tape', node: <p>tape</p> }, { id: 'world', node: <HomeMarkets /> }]} />);
    await settle();
    expect(document.querySelector('[data-widget="world"]')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks once for the board and once for its lines when the reader turns it on, and draws the four tiles', async () => {
    serve(() => answer({ ok: true, status: 'stored', card: CARD }));
    render(<CommandLayout sections={[{ id: 'markets-tape', node: <p>tape</p> }, { id: 'world', node: <HomeMarkets /> }]} />);
    fireEvent.click(screen.getByText('Customise'));
    fireEvent.click(document.querySelector('[role="dialog"] button[aria-label="Add Markets"]') as HTMLButtonElement);
    await settle();
    await settle();
    expect(calls('/api/updates/world')).toHaveLength(1);
    expect(calls('/api/updates/world/lines')).toHaveLength(1);
    // The four indexes the tiles show, and nothing else, are asked for.
    expect(decodeURIComponent(String(calls('/api/updates/world/lines')[0]![0]).split('symbols=')[1]!).split(',')).toEqual(['^AXJO', '^GSPC', '^N225', '^STOXX']);
    const card = document.querySelector('[data-widget="world"]') as HTMLElement;
    expect(within(card).getByRole('heading', { name: 'Markets' })).toBeTruthy();
    expect(tiles().map((tile) => tile.textContent?.slice(0, 4))).toEqual(['Aust', 'Asia', 'Euro', 'Unit']);
    expect(card.textContent).toContain("Thursday's close");
  });

  it('waits for the lines before it draws the figures, and draws them without lines when the lines do not come', async () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T05:00:00Z'));
    serve(() => answer({ ok: true, status: 'stored', card: CARD }), () => new Promise<Response>(() => {}));
    render(<HomeMarkets />);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(document.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Markets by region' })).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(LINES_WAIT_MS); });
    expect(tiles()).toHaveLength(4);
    for (const tile of tiles()) expect(tile.querySelector('svg')).toBeNull();
    expect(foot()).toBe('Source: Yahoo Finance');
  });

  it('says it could not read, never that nothing is stored, and Try again asks again', async () => {
    fetchMock.mockResolvedValueOnce(answer({ ok: false, reason: 'store_unavailable' }, 503));
    render(<HomeMarkets />);
    await settle();
    expect(screen.getByRole('alert').textContent).toContain('The markets could not be read just now.');
    expect(document.body.textContent).not.toContain('No closes read yet');
    serve(() => answer({ ok: true, status: 'stored', card: CARD }));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await settle();
    await settle();
    expect(calls('/api/updates/world')).toHaveLength(2);
    expect(tiles()).toHaveLength(4);
  });

  it('treats a network failure as could not read', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    render(<HomeMarkets />);
    await settle();
    expect(screen.getByRole('alert').textContent).toContain('could not be read');
  });

  it('says plainly when nothing is stored or recorded, and asks for no lines', async () => {
    serve(() => answer({ ok: true, status: 'empty' }));
    render(<HomeMarkets />);
    await settle();
    expect(screen.getByText('No closes read yet')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Lyra has read no market closes yet.');
    expect(document.body.textContent).not.toContain('could not be read');
    expect(calls('/api/updates/world/lines')).toHaveLength(0);
  });
});

describe('the Markets card', () => {
  const draw = (rows: WorldCardRow[] = ROWS, lines: RegionLines = LINES, nowMs = NOW) => render(<SimpleMarkets read={{ status: 'stored', card: { ...CARD, rows } }} lines={lines} nowMs={nowMs} />);

  it('draws Australia, Asia, Europe and the United States in that order, each with its index, its move and a line', () => {
    draw();
    expect(tiles().map((tile) => tile.textContent)).toEqual(['AustraliaEarlierASX 200-2.4%', 'AsiaNikkei 225-3.8%', 'EuropeSTOXX 600-0.6%', 'United StatesS&P 500+0.3%']);
    for (const tile of tiles()) expect(tile.querySelector('svg')).toBeTruthy();
    expect(screen.getByText('+0.3%').className).toContain('text-positive');
    expect(screen.getByText('-3.8%').className).toContain('text-negative');
  });

  it('opens Updates from every tile and from the card', () => {
    draw();
    expect(within(screen.getByRole('list', { name: 'Markets by region' })).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/updates', '/updates', '/updates', '/updates']);
    expect(screen.getByRole('link', { name: 'Open Updates' }).getAttribute('href')).toBe('/updates');
  });

  it('says where the closes come from in every state, and what the lines cover once they are drawn', () => {
    const { rerender } = render(<SimpleMarkets read={{ status: 'loading' }} />);
    expect(foot()).toBe('Source: Yahoo Finance');
    rerender(<SimpleMarkets read={{ status: 'failed' }} />);
    expect(foot()).toBe('Source: Yahoo Finance');
    rerender(<SimpleMarkets read={{ status: 'empty' }} />);
    expect(foot()).toBe('Source: Yahoo Finance');
    rerender(<SimpleMarkets read={{ status: 'stored', card: CARD }} lines={LINES} nowMs={NOW} />);
    expect(foot()).toBe('Lines show 30 closes · Source: Yahoo Finance');
    expect(document.body.textContent).not.toMatch(/Finnhub/i);
  });

  it('says the shared close once, by its weekday for a week and by its date after that, never as today', () => {
    const { container, rerender } = draw();
    expect(screen.getByText("Thursday's close")).toBeTruthy();
    expect(tiles()[1]?.querySelector('[data-tile-day]')).toBeNull();
    rerender(<SimpleMarkets read={{ status: 'stored', card: CARD }} lines={LINES} nowMs={Date.parse('2026-12-24T05:00:00Z')} />);
    expect(screen.getByText('Thu 17 Dec close')).toBeTruthy();
    expect(container.textContent).not.toContain("Thursday's");
    expect(container.textContent?.toLowerCase()).not.toContain('today');
  });

  it('says a market is trading now only while the board is fresh', () => {
    const australia = () => tiles()[0]?.querySelector('[data-tile-day]')?.textContent;
    // Read at 21:05 UTC and fresh until 21:15: four minutes later the market is trading now.
    const { rerender } = draw(ROWS, LINES, Date.parse('2026-12-17T21:09:00Z'));
    expect(australia()).toBe('Now');
    // Six hours later the stored board cannot say what the market is doing now.
    rerender(<SimpleMarkets read={{ status: 'stored', card: CARD }} lines={LINES} nowMs={Date.parse('2026-12-18T03:05:00Z')} />);
    expect(australia()).toBe('Earlier');
  });

  it('a close from another day says its own day on its tile: the weekday this week, the date once older', () => {
    const rows = [{ ...ROWS[0]!, day: 'Wed 16 Dec close', session: '2026-12-16' }, ...ROWS.slice(1)];
    const { rerender } = draw(rows);
    expect(tiles()[1]?.querySelector('[data-tile-day]')?.textContent).toBe('Wed');
    rerender(<SimpleMarkets read={{ status: 'stored', card: { ...CARD, rows } }} lines={LINES} nowMs={Date.parse('2026-12-30T05:00:00Z')} />);
    expect(tiles()[1]?.querySelector('[data-tile-day]')?.textContent).toBe('16 Dec');
  });

  it('a move measured from an earlier close than the day before says since when, comma or not', () => {
    expect(tileDay({ ...ROWS[0]!, since: 'Mon, 14 Dec' }, CARD.freshUntil, NOW, '2026-12-17')).toBe('since Mon');
    expect(tileDay({ ...ROWS[0]!, since: 'Mon 14 Dec' }, CARD.freshUntil, NOW, '2026-12-17')).toBe('since Mon');
  });

  it('recorded closes are finished sessions: none is trading, whatever the row says', () => {
    render(<SimpleMarkets read={{ status: 'recorded', card: { rows: ROWS } }} lines={LINES} nowMs={Date.parse('2026-12-17T21:09:00Z')} />);
    expect(document.body.textContent).not.toMatch(/Now|Earlier/);
  });

  it('keeps four tiles when a region has no close read, and says so on that tile with no figure', () => {
    const europe: WorldCardRow = { region: 'europe', label: 'Europe', index: null, symbol: null, change: null, tone: 'flat', trading: false, day: 'No index close read', session: null, since: null };
    draw([ROWS[0]!, europe, ROWS[3]!]);
    expect(tiles().map((tile) => tile.textContent)).toEqual(['AustraliaEarlierASX 200-2.4%', 'AsiaNikkei 225-3.8%', 'EuropeNo close read', 'United StatesNo close read']);
  });

  it('draws every state over the same hidden tiles, which hold the height and say nothing', () => {
    const hidden = () => [...document.querySelectorAll('[data-markets-body] > [aria-hidden="true"]')];
    const states = [{ status: 'loading' }, { status: 'failed' }, { status: 'empty' }, { status: 'stored', card: CARD }] as const;
    const { rerender } = render(<SimpleMarkets read={states[0]} />);
    for (const read of states) {
      rerender(<SimpleMarkets read={read} lines={LINES} nowMs={NOW} />);
      expect(hidden()).toHaveLength(2);
      for (const set of hidden()) {
        expect(set.className).toContain('invisible');
        expect(set.querySelectorAll('li')).toHaveLength(4);
        expect(set.querySelectorAll('svg')).toHaveLength(4);
        expect(set.querySelector('a, button')).toBeNull();
      }
      // The state itself is the one thing drawn over them.
      expect(document.querySelector('[data-markets-body]')?.children).toHaveLength(3);
    }
    rerender(<SimpleMarkets read={{ status: 'loading' }} />);
    expect(document.querySelectorAll('[aria-busy="true"] [data-skeleton]')).toHaveLength(4);
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('the hidden tiles carry the index each region shows when every close is recorded', () => {
    const bars = { times: [1_797_000_000, 1_797_086_400], closes: [100, 101] };
    const series = new Map(WORLD_CARD_INDEX_SYMBOLS.map((symbol) => [symbol, { bars, latest: '2026-12-17' } as unknown as StoredSeries]));
    const rows = recordedWorldCard(series).rows;
    const shown = marketTiles(rows, {}, '', NOW).tiles.map(({ name, sub }) => [name, sub]);
    expect(HEIGHT_TILES.map(({ name, sub }) => [name, sub])).toEqual(shown);
  });
});

describe('the lines on the Markets card', () => {
  it('draws only lines that cover the same span, and says the span', () => {
    expect(sameSpan(ROWS, LINES).words).toBe('Lines show 30 closes');
    expect([...sameSpan(ROWS, LINES).drawn.keys()].sort()).toEqual(['^AXJO', '^GSPC', '^N225', '^STOXX']);
    // One index has fewer closes kept: its line is left out, not drawn as wide as the others.
    const mixed = sameSpan(ROWS, { ...LINES, '^N225': line('^N225', 12, '2026-12-01') });
    expect(mixed.words).toBe('Lines show 30 closes');
    expect([...mixed.drawn.keys()].sort()).toEqual(['^AXJO', '^GSPC', '^STOXX']);
  });

  it('with no full line yet, draws those that start within days of each other and says when they start', () => {
    const young = sameSpan(ROWS, { '^N225': line('^N225', 12, '2026-12-01'), '^GSPC': line('^GSPC', 11, '2026-12-02'), '^AXJO': line('^AXJO', 4, '2026-12-11') });
    expect(young.words).toBe('Lines start 1 Dec');
    expect([...young.drawn.keys()].sort()).toEqual(['^GSPC', '^N225']);
  });

  it('draws nothing and says nothing where no index has two closes', () => {
    expect(sameSpan(ROWS, { '^N225': null, '^GSPC': line('^GSPC', 1) })).toEqual({ drawn: new Map(), words: null });
    expect(sameSpan(ROWS, {})).toEqual({ drawn: new Map(), words: null });
  });
});
