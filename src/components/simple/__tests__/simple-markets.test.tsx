// @vitest-environment jsdom
/**
 * Home's Markets card (home-v3.html, 24 Dec 2026): a tile a region with the one index that stands for it, its move
 * and its last 30 days. The moves' day is said once, a tile from another day says its own, a region with no close
 * read is named and never drawn, and a tile opens the rest of its region.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HomeMarkets, LINES_WAIT_MS, SimpleMarkets } from '@/components/simple/SimpleMarkets';
import type { RegionLine, WorldCard, WorldCardRow } from '@/lib/world/text';

const NOW = Date.parse('2026-12-20T05:00:00Z'); // Sun 20 Dec, 4pm in Sydney

const row = (extra: Partial<WorldCardRow> & Pick<WorldCardRow, 'region' | 'label'>): WorldCardRow => ({
  index: 'Index', symbol: '^X', change: '+0.1%', tone: 'up', trading: false, day: 'Fri 18 Dec close', session: '2026-12-18', since: null, ...extra,
});
const AUSTRALIA = row({ region: 'australia', label: 'Australia', index: 'ASX 200', symbol: '^AXJO', change: '-2.4%', tone: 'down' });
const ASIA = row({ region: 'asia', label: 'Asia', index: 'Nikkei 225', symbol: '^N225', change: '-3.8%', tone: 'down' });
const EUROPE = row({ region: 'europe', label: 'Europe', index: 'STOXX 600', symbol: '^STOXX', change: '-0.6%', tone: 'down' });
const US = row({
  region: 'us', label: 'United States', index: 'S&P 500', symbol: '^GSPC', change: '+0.3%',
  rest: [{ name: 'Nasdaq 100', change: '+0.5%', tone: 'up', session: '2026-12-18' }, { name: 'Dow Jones', change: '-0.1%', tone: 'down', session: '2026-12-17' }],
});
const CARD: WorldCard = { asOf: '2026-12-19T21:05:00.000Z', freshUntil: '2026-12-19T21:15:00.000Z', rows: [ASIA, EUROPE, US, AUSTRALIA] };

const line = (symbol: string, from = '2026-11-18', to = '2026-12-18'): RegionLine => ({ symbol, closes: [100, 104, 102], from, to });
const LINES = Object.fromEntries([AUSTRALIA, ASIA, EUROPE, US].map(({ symbol }) => [symbol!, line(symbol!)]));

const draw = (card: WorldCard, lines: Record<string, RegionLine | null> = LINES, nowMs = NOW) => render(<SimpleMarkets read={{ status: 'stored', card }} lines={lines} nowMs={nowMs} />);
const tiles = () => within(screen.getByRole('list', { name: 'Markets by region' })).getAllByRole('listitem');
const tile = (name: string) => tiles().find((item) => item.textContent?.startsWith(name))!;
const text = () => (document.body.textContent ?? '').replace(/\u00a0/g, ' ');

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Markets on Home', () => {
  it('draws a tile a region: the index that stands for it, its move, and its line', () => {
    draw(CARD);
    expect(tiles().map((item) => item.textContent)).toEqual(['AsiaNikkei 225-3.8%', 'EuropeSTOXX 600-0.6%', 'United StatesS&P 500+0.3%', 'AustraliaASX 200-2.4%']);
    for (const item of tiles()) expect(item.querySelector('svg path')).toBeTruthy();
    expect(text()).toContain("Friday's close · lines show 30 days");
    expect(text()).toContain('Daily closes from Yahoo Finance.');
  });

  it('says a day on a tile only where it is not the day the second line gives', () => {
    draw({ ...CARD, rows: [ASIA, EUROPE, { ...US, session: '2026-12-17' }, { ...AUSTRALIA, session: '2026-12-04' }] });
    const day = (name: string) => tile(name).querySelector('[data-tile-day]')?.textContent;
    expect([day('Asia'), day('Europe'), day('United States'), day('Australia')]).toEqual([undefined, undefined, 'Thu', '4 Dec']);
  });

  it('says Now for a market still trading, and only while the board is fresh', () => {
    const trading = { ...CARD, rows: [ASIA, EUROPE, US, { ...AUSTRALIA, trading: true, session: '2026-12-19' }] };
    draw(trading, LINES, Date.parse('2026-12-19T21:10:00Z'));
    expect(tile('Australia').querySelector('[data-tile-day]')?.textContent).toBe('Now');
    cleanup();
    draw(trading, LINES, NOW);
    expect(tile('Australia').querySelector('[data-tile-day]')?.textContent).toBe('Sat');
  });

  it('names a region with no close read, and draws no tile and no figure for it', () => {
    draw({ ...CARD, rows: [ASIA, { ...EUROPE, index: null, symbol: null, change: null, tone: 'flat', session: null, day: 'No index close read' }, US, AUSTRALIA] });
    expect(tiles()).toHaveLength(3);
    expect(text()).toContain('No close read for Europe.');
    expect(text()).not.toMatch(/0\.0%/);
  });

  it('draws the move and no line where no closes are recorded, and claims no span when no tile has one', () => {
    draw(CARD, { ...LINES, '^N225': null });
    expect(tile('Asia').querySelector('svg')).toBeNull();
    expect(tile('Asia').textContent).toContain('-3.8%');
    cleanup();
    draw(CARD, {});
    expect(text()).toContain("Friday's close");
    expect(text()).not.toMatch(/lines (show|start)/);
  });

  it('never draws a line over fewer days at the same width as the rest', () => {
    draw(CARD, { ...LINES, '^AXJO': line('^AXJO', '2026-12-10') });
    expect(tile('Australia').querySelector('svg')).toBeNull();
    expect(text()).toContain('lines show 30 days');
  });

  it('says the day the lines start from while fewer than 30 days are recorded', () => {
    draw(CARD, Object.fromEntries(Object.keys(LINES).map((symbol) => [symbol, line(symbol, '2026-12-07')])));
    expect(text()).toContain('lines start 7 Dec');
    expect(text()).not.toContain('30 days');
  });

  it('opens the rest of a region under the tiles, one region at a time, and closes it again', () => {
    draw({ ...CARD, rows: [{ ...ASIA, rest: [{ name: 'KOSPI', change: '+1.0%', tone: 'up', session: '2026-12-18' }] }, EUROPE, US, AUSTRALIA] });
    expect(text()).not.toContain('Nasdaq 100');
    const us = within(tile('United States')).getByRole('button');
    expect(us.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(us);
    expect(us.getAttribute('aria-expanded')).toBe('true');
    const rest = screen.getByRole('group', { name: 'More in United States' });
    // The Dow is from another day than the tile, so it says so; the Nasdaq is not.
    expect(within(rest).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Nasdaq 100+0.5%', 'Dow Jones-0.1%Thu 17 Dec close']);
    fireEvent.click(within(tile('Asia')).getByRole('button'));
    expect(screen.queryByRole('group', { name: 'More in United States' })).toBeNull();
    expect(screen.getByRole('group', { name: 'More in Asia' }).textContent).toContain('KOSPI');
    fireEvent.click(within(tile('Asia')).getByRole('button'));
    expect(screen.queryByRole('group', { name: 'More in Asia' })).toBeNull();
  });

  it('opens Updates from a tile whose region has nothing more to show', () => {
    draw(CARD);
    expect(within(tile('Europe')).getByRole('link').getAttribute('href')).toBe('/updates');
  });

  it('never calls a recorded close a market that is trading', () => {
    render(<SimpleMarkets read={{ status: 'recorded', card: { rows: [{ ...ASIA, trading: true }, US] } }} lines={LINES} nowMs={NOW} />);
    expect(document.querySelector('[data-tile-day]')).toBeNull();
    expect(text()).toContain("Friday's close");
  });
});

describe('the reads behind it', () => {
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const board = { ok: true, status: 'stored', card: CARD };
  const reads = (world: () => Promise<Response>, lines: () => Promise<Response>) => {
    const mock = vi.fn((url: string) => (url === '/api/updates/world' ? world() : lines()));
    vi.stubGlobal('fetch', mock);
    return mock;
  };
  const settle = () => act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOW));
  });
  afterEach(() => vi.useRealTimers());

  it('asks for the board, then for the lines of the indexes it shows', async () => {
    const mock = reads(async () => answer(board), async () => answer({ ok: true, status: 'ok', lines: LINES }));
    render(<HomeMarkets />);
    expect(document.querySelectorAll('[data-skeleton]')).toHaveLength(4);
    await settle();
    await settle();
    expect(mock.mock.calls.map(([url]) => decodeURIComponent(url))).toEqual(['/api/updates/world', '/api/updates/world/lines?symbols=^AXJO,^GSPC,^N225,^STOXX']);
    expect(tile('Asia').querySelector('svg path')).toBeTruthy();
  });

  it('draws the moves without lines when the lines could not be read', async () => {
    reads(async () => answer(board), async () => answer({ ok: false, reason: 'store_unavailable' }, 503));
    render(<HomeMarkets />);
    await settle();
    await settle();
    expect(tiles()).toHaveLength(4);
    expect(document.querySelector('li svg')).toBeNull();
    expect(text()).not.toMatch(/could not be read|lines (show|start)/);
  });

  it('does not wait on slow lines for longer than its limit', async () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    reads(async () => answer(board), () => new Promise(() => {}));
    render(<HomeMarkets />);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(screen.queryByRole('list', { name: 'Markets by region' })).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(LINES_WAIT_MS); });
    expect(tiles()).toHaveLength(4);
  });

  it('says it could not read, never that there is nothing, and Try again asks again', async () => {
    let up = false;
    reads(async () => (up ? answer(board) : answer({ ok: false }, 503)), async () => answer({ ok: true, status: 'ok', lines: LINES }));
    render(<HomeMarkets whenNone={<p>strip</p>} />);
    await settle();
    expect(screen.getByRole('alert').textContent).toContain('could not be read just now');
    expect(text()).not.toContain('strip');
    up = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await settle();
    await settle();
    expect(tiles()).toHaveLength(4);
  });

  it('leaves its place to what the page gives it where no closes are kept at all', async () => {
    reads(async () => answer({ ok: true, status: 'empty' }), async () => answer({ ok: true, status: 'unconfigured' }));
    render(<HomeMarkets whenNone={<p>strip</p>} />);
    await settle();
    expect(text()).toBe('strip');
  });
});
