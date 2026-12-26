// @vitest-environment jsdom
/**
 * Home's Markets card (off by default): a tile for each region. It asks for the stored world board only while the
 * reader has it on, then for the lines; tells loading, nothing stored, could not read and the board apart; says the
 * day its closes are from once; and always draws four tiles over the same hidden ones, so it never changes height.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandLayout } from '@/components/CommandLayout';
import { HEIGHT_TILES, HomeMarkets, LAST_LINE_LETTERS, lastLine, LINES_WAIT_MS, marketTiles, ownDay, sameSpan, shortIndex, SimpleMarkets, type RegionLines } from '@/components/simple/SimpleMarkets';
import { MoodRow } from '@/components/market-mood/MoodRow';
import { HOME_WIDGETS, saveCommandLayout } from '@/lib/command-layout';
import { BOARD_INSTRUMENTS } from '@/lib/world/instruments';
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
  it('is on before the reader has chosen: it asks once for the board and once for its lines, and draws the four tiles', async () => {
    expect(HOME_WIDGETS.world.on).toBe(true);
    serve(() => answer({ ok: true, status: 'stored', card: CARD }));
    render(<CommandLayout sections={[{ id: 'markets-tape', node: <p>tape</p> }, { id: 'world', node: <HomeMarkets /> }]} />);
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

  it('stays off for a reader whose saved Home has it off, and the request it began is dropped', async () => {
    // Saved while the card was off by default: the layout had seen it and kept it hidden.
    saveCommandLayout({ order: ['markets-tape', 'world'], hidden: ['world'] });
    render(<CommandLayout sections={[{ id: 'markets-tape', node: <p>tape</p> }, { id: 'world', node: <HomeMarkets /> }]} />);
    await settle();
    expect(document.querySelector('[data-widget="world"]')).toBeNull();
    expect(document.querySelector('[data-widget="markets-tape"]')).toBeTruthy();
    // Home draws Lyra's own list first and the saved one a moment later, as it does for every card that is on by
    // default. The card is there for that moment only, and what it asked for is abandoned with it.
    expect(calls('/api/updates/world/lines')).toHaveLength(0);
    for (const [, options] of calls('/api/updates/world')) expect((options as RequestInit).signal?.aborted).toBe(true);
  });

  it('waits for the lines before it draws the figures, and draws them without lines when the lines do not come', async () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T05:00:00Z'));
    serve(() => answer({ ok: true, status: 'stored', card: CARD }), () => new Promise<Response>(() => {}));
    render(<HomeMarkets />);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(document.querySelector('[aria-busy="true"]')).toBeTruthy();
    // Still waiting: the tiles are there to press, with no figure on any of them yet.
    expect(tiles().map((tile) => tile.textContent)).toEqual(['AustraliaReading', 'AsiaReading', 'EuropeReading', 'United StatesReading']);
    await act(async () => { await vi.advanceTimersByTimeAsync(LINES_WAIT_MS); });
    expect(tiles()).toHaveLength(4);
    for (const tile of tiles()) expect(tile.querySelector('svg')).toBeNull();
    // No lines drawn, so nothing is said about lines.
    expect(foot()).toBe('Was open: Australia · Source: Yahoo Finance');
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
    expect(tiles().map((tile) => tile.textContent)).toEqual(['AustraliaASX 200-2.4%', 'AsiaNikkei 225-3.8%', 'EuropeSTOXX 600-0.6%', 'United StatesS&P 500+0.3%']);
    for (const tile of tiles()) expect(tile.querySelector('svg')).toBeTruthy();
    // A region's name has the tile's top line to itself: more words there cut "United States" short on a phone.
    expect(document.querySelector('[data-tile-day]')).toBeNull();
    expect(screen.getByText('+0.3%').className).toContain('text-positive');
    expect(screen.getByText('-3.8%').className).toContain('text-negative');
  });

  it('opens Updates from every tile and from the card, and each tile says so', () => {
    draw([ROWS[0]!, ROWS[2]!, ROWS[3]!]);
    const links = within(screen.getByRole('list', { name: 'Markets by region' })).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/updates', '/updates', '/updates', '/updates']);
    // Heard whole, with where it goes: Updates, never the region's own page.
    expect(links.map((link) => link.getAttribute('aria-label'))).toEqual([
      'Australia, ASX 200 -2.4%, open Updates', 'Asia, Nikkei 225 -3.8%, open Updates', 'Europe, no close read, open Updates', 'United States, S&P 500 +0.3%, open Updates',
    ]);
    expect(screen.getByRole('link', { name: 'Open Updates' }).getAttribute('href')).toBe('/updates');
  });

  it('says where the closes come from in every state, and what the lines cover once they are drawn', () => {
    const { rerender } = render(<SimpleMarkets read={{ status: 'loading' }} />);
    expect(foot()).toBe('Source: Yahoo Finance');
    rerender(<SimpleMarkets read={{ status: 'failed' }} />);
    expect(foot()).toBe('Source: Yahoo Finance');
    rerender(<SimpleMarkets read={{ status: 'empty' }} />);
    expect(foot()).toBe('Source: Yahoo Finance');
    rerender(<SimpleMarkets read={{ status: 'stored', card: { ...CARD, rows: ROWS.map((row) => ({ ...row, trading: false, session: '2026-12-17' })) } }} lines={LINES} nowMs={NOW} />);
    expect(foot()).toBe('Lines show 30 closes · Source: Yahoo Finance');
    expect(document.body.textContent).not.toMatch(/Finnhub/i);
  });

  it('says the shared close once, by its weekday for a week and by its date after that, never as today', () => {
    const { container, rerender } = draw();
    expect(screen.getByText("Thursday's close")).toBeTruthy();
    expect(foot()).not.toContain('Asia');
    rerender(<SimpleMarkets read={{ status: 'stored', card: CARD }} lines={LINES} nowMs={Date.parse('2026-12-24T05:00:00Z')} />);
    expect(screen.getByText('Thu 17 Dec close')).toBeTruthy();
    expect(container.textContent).not.toContain("Thursday's");
    expect(container.textContent?.toLowerCase()).not.toContain('today');
  });

  it('says a market is trading now only while the board is fresh, under the tiles', () => {
    // Read at 21:05 UTC and fresh until 21:15: four minutes later the market is trading now.
    const { rerender } = draw(ROWS, LINES, Date.parse('2026-12-17T21:09:00Z'));
    expect(foot()).toBe('Open now: Australia · Lines show 30 closes · Source: Yahoo Finance');
    // Six hours later the stored board cannot say what the market is doing now.
    rerender(<SimpleMarkets read={{ status: 'stored', card: CARD }} lines={LINES} nowMs={Date.parse('2026-12-18T03:05:00Z')} />);
    expect(foot()).toBe('Was open: Australia · Lines show 30 closes · Source: Yahoo Finance');
  });

  it('when every market read was trading, the second line says so only while the board is fresh', () => {
    const rows = ROWS.slice(2).map((row) => ({ ...row, trading: true }));
    const { container, rerender } = draw(rows, LINES, Date.parse('2026-12-17T21:09:00Z'));
    expect(screen.getByText('Trading now')).toBeTruthy();
    // 21:30, with the board fresh until 21:15: the header and the last line agree that it is not now.
    rerender(<SimpleMarkets read={{ status: 'stored', card: { ...CARD, rows } }} lines={LINES} nowMs={Date.parse('2026-12-17T21:30:00Z')} />);
    expect(container.textContent).not.toMatch(/trading now|open now/i);
    expect(screen.getByText('Fri 18 Dec, while trading')).toBeTruthy();
    expect(foot()).toBe('Was open: Australia, United States · Lines show 30 closes · Source: Yahoo Finance');
  });

  it('a close from another day says its own day under the tiles: the weekday this week, the date once older', () => {
    const rows = [{ ...ROWS[0]!, day: 'Wed 16 Dec close', session: '2026-12-16' }, ...ROWS.slice(1)];
    const { rerender } = draw(rows);
    expect(foot()).toBe('Was open: Australia · Asia Wed · Lines show 30 closes · Source: Yahoo Finance');
    rerender(<SimpleMarkets read={{ status: 'stored', card: { ...CARD, rows } }} lines={LINES} nowMs={Date.parse('2026-12-30T05:00:00Z')} />);
    expect(foot()).toBe('Was open: Australia · Asia 16 Dec · Lines show 30 closes · Source: Yahoo Finance');
  });

  it('a move measured from an earlier close than the day before says since when, comma or not', () => {
    expect(ownDay({ ...ROWS[0]!, since: 'Mon, 14 Dec' }, NOW, '2026-12-17')).toBe('since Mon');
    expect(ownDay({ ...ROWS[0]!, since: 'Mon 14 Dec' }, NOW, '2026-12-17')).toBe('since Mon');
  });

  it('recorded closes are finished sessions: none is trading, whatever the row says', () => {
    render(<SimpleMarkets read={{ status: 'recorded', card: { rows: ROWS } }} lines={LINES} nowMs={Date.parse('2026-12-17T21:09:00Z')} />);
    expect(document.body.textContent).not.toMatch(/trading/i);
  });

  it('says the last line whole when it fits, and shorter by steps when it does not', () => {
    const lines = 'Lines show 30 closes';
    expect(lastLine(null, [], lines)).toBe('Lines show 30 closes · Source: Yahoo Finance');
    // Regions on the same other day are named together; one on its own is named with its day.
    expect(lastLine(null, [['Asia', 'since Mon'], ['Europe', 'since Mon']], lines)).toBe('Since Mon: Asia, Europe · Lines show 30 closes · Source: Yahoo Finance');
    expect(lastLine(null, [['Asia', 'Wed'], ['Europe', 'Wed'], ['United States', 'since Mon']], lines)).toBe('Wed: Asia, Europe · United States since Mon · Source: Yahoo Finance');
    expect(lastLine(null, [['Asia', 'since Mon'], ['Europe', 'since Thu']], lines)).toBe('Since: Asia Mon, Europe Thu · Lines show 30 closes · Source: Yahoo Finance');
    // Too long with the words about the lines: they go first.
    expect(lastLine({ head: 'Was open', regions: ['United States'] }, [['Australia', '16 Dec'], ['Asia', '15 Dec']], lines)).toBe('Was open: United States · Australia 16 Dec · Asia 15 Dec · Source: Yahoo Finance');
    // Still too long: "US". This is the 99-letter case, two regions back from different holidays and a third on another day.
    expect(lastLine({ head: 'Was open', regions: ['Australia'] }, [['Asia', 'Mon'], ['Europe', 'since Thu'], ['United States', 'since Wed']], lines)).toBe('Was open: Australia · Asia Mon · Since: Europe Thu, US Wed · Source: Yahoo Finance');
    // And still: the source by its name alone.
    expect(lastLine({ head: 'Open now', regions: ['Australia'] }, [['Asia', '16 Dec'], ['Europe', '26 Nov'], ['United States', 'since Mon']], lines)).toBe('Open now: Australia · Asia 16 Dec · Europe 26 Nov · US since Mon · Yahoo Finance');
  });

  it('keeps the last line to the letters three lines hold at 320, in every case four regions can give', () => {
    const regions = ['Australia', 'Asia', 'Europe', 'United States'];
    // What one region can be: open, a close on the card's day, a close on another day (this week or older), or a move
    // measured since an earlier close.
    const kinds = ['open', 'shared', 'Wed', '16 Dec', '26 Nov', '15 Dec', 'since Mon', 'since Tue', 'since Wed', 'since Thu'];
    const closes = new Set(['shared', 'Wed', '16 Dec', '26 Nov', '15 Dec']);
    let longest = '';
    let cases = 0;
    for (const a of kinds) for (const b of kinds) for (const c of kinds) for (const d of kinds) {
      const mix = [a, b, c, d];
      // The card's day is some shut region's day: one with a plain close on it, or one whose move is "since".
      const shut = mix.filter((kind) => closes.has(kind));
      if (shut.length > 0 && !shut.includes('shared') && !mix.some((kind) => kind.startsWith('since'))) continue;
      const open = regions.filter((_, at) => mix[at] === 'open');
      const own = regions.flatMap((region, at) => (mix[at] === 'open' || mix[at] === 'shared' ? [] : [[region, mix[at]!] as const]));
      for (const head of ['Open now', 'Was open']) {
        const line = lastLine(open.length ? { head, regions: open } : null, own, 'Lines start 12 Dec');
        cases += 1;
        // Whatever gives way, the source is named and every region with something to say is still in the line.
        expect(line.endsWith('Yahoo Finance'), line).toBe(true);
        for (const region of [...open, ...own.map(([region]) => region)]) expect(line.includes(region) || (region === 'United States' && /\bUS\b/.test(line)), `${region} in "${line}"`).toBe(true);
        if (line.length > longest.length) longest = line;
      }
    }
    expect(cases).toBeGreaterThan(18_000);
    expect(longest.length, longest).toBeLessThanOrEqual(LAST_LINE_LETTERS);
  });

  it('carries Market mood under the tiles in every state of its own, whatever the mood row says', () => {
    const { rerender } = render(<SimpleMarkets read={{ status: 'loading' }} mood={<MoodRow />} />);
    for (const read of [{ status: 'loading' }, { status: 'failed' }, { status: 'empty' }, { status: 'stored', card: CARD }] as const) {
      rerender(<SimpleMarkets read={read} lines={LINES} nowMs={NOW} mood={<MoodRow />} />);
      const row = screen.getByRole('link', { name: /Market mood/ });
      expect(row.getAttribute('href')).toBe('/world/mood');
      expect(document.querySelector('[data-markets-foot]')!.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('keeps room for its last line while it reads and with its figures, so words about a region move nothing', () => {
    const { rerender } = render(<SimpleMarkets read={{ status: 'loading' }} />);
    const room = () => document.querySelector('[data-markets-foot]')?.className;
    const kept = room();
    // Three lines and the 4px above and below them: the padding is inside the kept height.
    expect(kept).toContain('min-h-[calc(3lh+8px)]');
    expect(kept).toContain('min-[440px]:min-h-[calc(2lh+8px)]');
    rerender(<SimpleMarkets read={{ status: 'stored', card: CARD }} lines={LINES} nowMs={NOW} />);
    expect(room()).toBe(kept);
    // No figure is coming, so the line is as short as what it says.
    for (const read of [{ status: 'failed' }, { status: 'empty' }] as const) {
      rerender(<SimpleMarkets read={read} lines={LINES} nowMs={NOW} />);
      expect(foot()).toBe('Source: Yahoo Finance');
      expect(room()).not.toContain('min-h');
    }
  });

  it('keeps four tiles when a region has no close read, and says so on that tile with no figure', () => {
    const europe: WorldCardRow = { region: 'europe', label: 'Europe', index: null, symbol: null, change: null, tone: 'flat', trading: false, day: 'No index close read', session: null, since: null };
    draw([ROWS[0]!, europe, ROWS[3]!]);
    expect(tiles().map((tile) => tile.textContent)).toEqual(['AustraliaASX 200-2.4%', 'AsiaNikkei 225-3.8%', 'EuropeNo close read', 'United StatesNo close read']);
  });

  it('waits and draws its figures over the same hidden tiles, which hold the height and say nothing', () => {
    const hidden = () => [...document.querySelectorAll('[data-markets-body] > [aria-hidden="true"]')];
    const states = [{ status: 'loading' }, { status: 'stored', card: CARD }, { status: 'recorded', card: { rows: ROWS } }] as const;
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
    // With no tile to come there is nothing under the words to leave a gap.
    for (const read of [{ status: 'failed' }, { status: 'empty' }] as const) {
      rerender(<SimpleMarkets read={read} lines={LINES} nowMs={NOW} />);
      expect(hidden()).toHaveLength(0);
      expect(document.querySelector('[data-markets-body]')?.children).toHaveLength(1);
    }
    rerender(<SimpleMarkets read={{ status: 'loading' }} />);
    // While it reads, the four tiles are already there to press, in the places they keep: no link arrives later.
    expect(Array.from(document.querySelectorAll('[aria-busy="true"] a')).map((link) => `${link.getAttribute('aria-label')} > ${link.getAttribute('href')}`)).toEqual([
      'Australia, reading, open Updates > /updates', 'Asia, reading, open Updates > /updates', 'Europe, reading, open Updates > /updates', 'United States, reading, open Updates > /updates',
    ]);
    // The waiting tiles fill the kept height in two rows of one height, as the finished ones do, so none drops when its figure comes.
    expect(document.querySelector('[aria-busy="true"]')?.className).toBe('grid');
    expect(document.querySelector('[data-markets-body]')?.className).toContain('[&_ul]:auto-rows-fr');
    expect(document.querySelector('[aria-busy="true"]')?.textContent).toBe('AustraliaReadingAsiaReadingEuropeReadingUnited StatesReadingReading the markets');
  });

  it('writes no index name longer than the hidden tiles hold, and says the whole name aloud', () => {
    const names = BOARD_INSTRUMENTS.filter((instrument) => instrument.kind === 'index').map((instrument) => instrument.label);
    expect(names.length).toBeGreaterThan(20);
    for (const { label, symbol } of BOARD_INSTRUMENTS.filter((instrument) => instrument.kind === 'index')) {
      expect(shortIndex(label, symbol).length, label).toBeLessThanOrEqual('Nikkei 225'.length);
      // A row stored before it carried its symbol is cut short the same way.
      expect(shortIndex(label), label).toBe(shortIndex(label, symbol));
    }
    // The names the Telegram pulse uses for the same indexes.
    expect(['^STI', '^SOX', '^STOXX50E'].map((symbol) => shortIndex('', symbol))).toEqual(['Singapore', 'US chips', 'Euro Stoxx']);
    draw([{ ...ROWS[0]!, index: 'Shanghai Composite', symbol: '000001.SS' }, ...ROWS.slice(1)], {});
    expect(tiles()[1]?.textContent).toBe('AsiaShanghai-3.8%');
    expect(screen.getByRole('link', { name: 'Asia, Shanghai Composite -3.8%, open Updates' })).toBeTruthy();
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
