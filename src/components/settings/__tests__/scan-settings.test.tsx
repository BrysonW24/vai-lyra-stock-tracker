// @vitest-environment jsdom
/**
 * Settings with an account, as learn-settings-v3.html draws it. The tests of the count, the paused and not
 * scanned names, the unknown words, the sort and the failed read came from the old account view of
 * SettingsPanel (settings-scan-count-384, settings-scans-438, settings-unknown-438, settings-first-run-484).
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScanSettings } from '@/components/settings/ScanSettings';
import { demoDashboardData } from '@/lib/demo-data';
import type { ScanLines } from '@/lib/watch-lines';
import type { DashboardData, SignalRow, TickerSetting } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/settings' }));

const READ_AT = '2026-12-24T10:41:00Z';
beforeEach(() => {
  installMemoryStorage();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(READ_AT) });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const SYMBOLS = ['AAAA', 'BBBB', 'CCCC', 'DDDD', 'EEEE', 'FFFF'];
const ticker = (symbol: string, extra: Partial<TickerSetting> = {}): TickerSetting => ({
  ...demoDashboardData.tickers[0]!, symbol, companyName: `${symbol} Example`, sector: 'Technology', industry: 'Semiconductors', exchange: 'NASDAQ', isActive: true, scanEnabled: true, ...extra,
});
const signal = (symbol: string, extra: Partial<SignalRow> = {}): SignalRow => ({
  ...demoDashboardData.signals[0]!, symbol, companyName: `${symbol} Example`, sample: false, close: 100, priceChange1d: 1.2, priceDay: '2026-12-23', priceFinal: true, ...extra,
});
const account = (tickers = SYMBOLS.map((symbol) => ticker(symbol)), extra: Partial<DashboardData> = {}): DashboardData => ({
  ...demoDashboardData, mode: 'supabase', tickers, signals: tickers.map(({ symbol }) => signal(symbol)), ...extra,
});
const draw = async (data: DashboardData, lines: Promise<ScanLines> = Promise.resolve({})) => {
  let view!: ReturnType<typeof render>;
  await act(async () => { view = render(<ScanSettings data={data} lines={lines} readAt={READ_AT} />); });
  return view;
};
/** A name's closes, ending on a day. */
const to = (closes: Array<number | null>, day = '2026-12-23') => ({ closes, to: day });
const names = () => screen.getByRole('region', { name: 'Names' });
const rows = () => within(names()).queryAllByRole('listitem');
const rowOf = (symbol: string) => rows().find((row) => row.textContent?.includes(symbol))!;
const count = () => screen.getByRole('region', { name: 'Scan list' });
const search = (value: string) => fireEvent.change(screen.getByLabelText('Find a name'), { target: { value } });

describe('the count', () => {
  it('leaves out names that are on file but not scanned, or paused, and says how many of each', async () => {
    await draw(account([ticker('AAAA'), ticker('BBBB'), ticker('CCCC'), ticker('DDDD', { scanEnabled: false }), ticker('EEEE', { isActive: false })]));
    expect(count().textContent).toContain('Lyra scans3names');
    expect(within(count()).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['3 scanned', '1 paused', '1 on file, not scanned']);
    expect(within(count()).getByRole('img', { name: '3 scanned, 1 paused, 1 on file, not scanned' })).toBeTruthy();
  });

  it('draws no bar when every name is scanned', async () => {
    await draw(account());
    expect(count().textContent).toContain('Lyra scans6names');
    expect(within(count()).queryByRole('img')).toBeNull();
  });

  it.each([
    [{ listed: 99, scored: 99, priceOnly: 0 }, 'All 99 scored on the last scan'],
    [{ listed: 99, scored: 97, priceOnly: 2 }, '97 of 99 scored on the last scan'],
  ])('says how the last scan went: %o', async (coverage, words) => {
    await draw(account(undefined, { latestRun: { ...demoDashboardData.latestRun, coverage } }));
    expect(within(count()).getByText(words)).toBeTruthy();
  });

  it('says when that scan finished, on a phone as well', async () => {
    const finishedAt = '2026-12-24T09:05:00Z';
    await draw(account(undefined, { latestRun: { ...demoDashboardData.latestRun, finishedAt, coverage: { listed: 6, scored: 6, priceOnly: 0 } } }));
    expect(count().querySelector('time')?.getAttribute('datetime')).toBe(finishedAt);
    expect(count().querySelector('time')?.textContent).toMatch(/24 Dec|25 Dec/);
  });

  it('says nothing of the last scan when its counts are unavailable', async () => {
    await draw(account(undefined, { latestRun: { ...demoDashboardData.latestRun, coverage: undefined } }));
    expect(count().textContent).not.toMatch(/last scan/);
  });
});

describe('the rows', () => {
  it('lead with the price and the move, and open the stock', async () => {
    await draw(account(undefined, { signals: [signal('AAAA', { close: 254.1, priceChange1d: 0.8 }), signal('BBBB', { close: 20, priceChange1d: -1.5 })] }));
    expect(rowOf('AAAA').textContent).toMatch(/254\.10.*\+0\.8/);
    expect(rowOf('BBBB').textContent).toMatch(/20\.00.*-1\.5/);
    expect(within(rowOf('AAAA')).getByRole('link').getAttribute('href')).toBe('/tickers/AAAA');
    expect(names().textContent).not.toMatch(/score/i);
  });

  it('say a move or a price that was not read, never a nought', async () => {
    await draw(account(undefined, { signals: [signal('AAAA', { priceChange1d: Number.NaN })] }));
    expect(rowOf('AAAA').textContent).toContain('Move not read');
    expect(rowOf('BBBB').textContent).toContain('Price not read');
    expect(within(rowOf('BBBB')).queryByRole('link')).toBeNull();
  });

  it("never show a sample row's figures as the scan's", async () => {
    await draw(account(undefined, { signals: [signal('AAAA', { sample: true, close: 777 })] }));
    expect(rowOf('AAAA').textContent).toContain('Price not read');
    expect(names().textContent).not.toContain('777');
  });

  it('say which day the moves are from', async () => {
    const { unmount } = await draw(account());
    expect(within(names()).getByRole('status').textContent).toBe('Price and the move on Wednesday');
    unmount();
    await draw(account(undefined, { signals: SYMBOLS.map((symbol) => signal(symbol, { priceDay: '2026-12-24', priceFinal: false })) }));
    expect(within(names()).getByRole('status').textContent).toBe("Price and today's move");
  });

  it('show four names, then every name, with the ones not scanned saying so and showing no price', async () => {
    const tickers = [ticker('ZZZZ', { scanEnabled: false }), ticker('YYYY', { isActive: false }), ...SYMBOLS.map((symbol) => ticker(symbol))];
    await draw(account(tickers));
    expect(rows()).toHaveLength(4);
    expect(names().textContent).not.toMatch(/ZZZZ|YYYY/);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 8' }));
    expect(rows()).toHaveLength(8);
    expect(rowOf('ZZZZ').textContent).toContain('Not scanned');
    expect(rowOf('YYYY').textContent).toContain('Paused');
    expect(rowOf('ZZZZ').textContent).not.toMatch(/\d/);
    expect(screen.queryByRole('button', { name: /^Show all/ })).toBeNull();
  });

  it('leave out a sector, industry or exchange that is not known, never printing Unknown', async () => {
    await draw(account([ticker('AAAA', { sector: 'Unknown', industry: 'Unknown' }), ticker('BBBB', { exchange: 'NYSE' })]));
    expect(document.body.textContent).not.toContain('Unknown');
    expect(rowOf('AAAA').querySelector('[data-kind]')?.textContent).toBe('NASDAQ');
    // One known sector says nothing, so it stays off the rows.
    expect(rowOf('BBBB').querySelector('[data-kind]')?.textContent).toBe('Semiconductors · NYSE');
  });
});

describe('where the prices are from', () => {
  const source = () => names().querySelector('[data-scan-source]')!;

  it('names the source and the day under the list, and keeps both while a search is typed', async () => {
    await draw(account());
    expect(source().textContent).toContain("Prices: Yahoo Finance, Wednesday's close");
    search('AAAA');
    expect(within(names()).getByRole('status').textContent).toBe('1 of 6 names');
    expect(source().textContent).toContain("Prices: Yahoo Finance, Wednesday's close");
  });

  it('names each exchange and its day when the names are from different sessions', async () => {
    await draw(account([ticker('AAAA'), ticker('BBBB.AX')], { signals: [signal('AAAA'), signal('BBBB.AX', { priceDay: '2026-12-24' })] }));
    expect(source().textContent).toMatch(/^Prices: Yahoo Finance, .*US Wednesday's close/);
    expect(source().textContent).toMatch(/ASX .*close/);
  });

  it('names no source for a list with no price, or only a sample', async () => {
    await draw(account(undefined, { signals: [signal('AAAA', { sample: true })] }));
    expect(source().textContent).not.toMatch(/Yahoo/);
  });

  it("names the lines' source and the day they end on, and both days when they differ", async () => {
    const lines = () => names().querySelector('[data-lines-source]')!.textContent;
    const { unmount } = await draw(account(), Promise.resolve({ AAAA: to([100, 102]) }));
    expect(lines()).toBe('Lines: Yahoo Finance daily closes to Wed 23 Dec');
    unmount();
    await draw(account(), Promise.resolve({ AAAA: to([100, 102], '2026-12-22'), BBBB: to([50, 60]) }));
    expect(lines()).toBe('Lines: Yahoo Finance daily closes, ending Tue 22 Dec to Wed 23 Dec');
    cleanup();
    await draw(account());
    expect(lines()).toBe('\u00a0');
  });
});

describe('the 30-day lines', () => {
  const span = () => names().querySelector('[data-lines-span]')!;
  /** How tall a row's line is drawn, in the picture's own 0 to 100. */
  const tall = (symbol: string) => {
    const heights = [...rowOf(symbol).querySelector('[data-line]')!.getAttribute('d')!.matchAll(/[ML][\d.-]+ ([\d.-]+)/g)].map((match) => Number(match[1]));
    return Math.max(...heights) - Math.min(...heights);
  };

  it('join rows already on screen, into room kept for them and for the words that name them', async () => {
    let arrive!: (lines: ScanLines) => void;
    await draw(account(), new Promise<ScanLines>((resolve) => { arrive = resolve; }));
    expect(rows()).toHaveLength(4);
    expect(rowOf('AAAA').querySelector('[data-line]')).toBeNull();
    expect(rowOf('AAAA').querySelector('[data-line-room]')).toBeTruthy();
    expect(span().textContent).toBe('\u00a0');
    expect(span().getAttribute('aria-hidden')).toBe('true');
    await act(async () => arrive({ AAAA: to([10, null, 12]), BBBB: to([12, 11, 10]) }));
    expect(rowOf('AAAA').querySelector('[data-line]')?.getAttribute('data-line')).toBe('up');
    expect(rowOf('BBBB').querySelector('[data-line]')?.getAttribute('data-line')).toBe('down');
    expect(rowOf('CCCC').querySelector('[data-line]')).toBeNull();
    expect(span().getAttribute('aria-hidden')).toBeNull();
  });

  it('share one scale, printed once: a name that went ten times as far is drawn ten times as tall', async () => {
    await draw(account(), Promise.resolve({ AAAA: to([100, 102]), BBBB: to([50, 60]) }));
    expect(tall('BBBB') / tall('AAAA')).toBeCloseTo(10, 0);
    expect(span().textContent).toBe('lines show 30 days, 0% to +20%');
  });

  it('take the scale from the names on screen, not from one still behind Show all', async () => {
    await draw(account(), Promise.resolve({ AAAA: to([100, 102]), BBBB: to([50, 60]), FFFF: to([10, 30]) }));
    expect(span().textContent).toBe('lines show 30 days, 0% to +20%');
    fireEvent.click(screen.getByRole('button', { name: 'Show all 6' }));
    expect(span().textContent).toBe('lines show 30 days, 0% to +200%');
  });

  it('leave the rows standing when they cannot be read', async () => {
    const cut = Promise.reject<ScanLines>(new Error('cut off'));
    // The page takes hold of it only once drawn, so the test run is told now that it is expected.
    cut.catch(() => undefined);
    await draw(account(), cut);
    expect(rows()).toHaveLength(4);
    expect(rowOf('AAAA').textContent).toContain('100.00');
    expect(span().textContent).toBe('\u00a0');
  });
});

describe('finding and sorting', () => {
  it('finds a name by ticker or company, one that is not scanned too, and says how many', async () => {
    await draw(account([...SYMBOLS.map((symbol) => ticker(symbol)), ticker('ZZZZ', { companyName: 'Made Up Mining', scanEnabled: false })]));
    search('made up');
    expect(rows()).toHaveLength(1);
    expect(rowOf('ZZZZ').textContent).toContain('Not scanned');
    expect(within(names()).getByRole('status').textContent).toBe('1 of 7 names');
  });

  it('gives a search with no match a way back to the list', async () => {
    await draw(account());
    search('zzqq');
    expect(within(names()).getByText('No name matches "zzqq"')).toBeTruthy();
    expect(within(names()).getByText('Try the ticker or the company name.')).toBeTruthy();
    expect(within(names()).getByRole('status').textContent).toBe('0 of 6 names');
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(rows()).toHaveLength(4);
  });

  it('sorts the whole list, and offers the sector only when the names span more than one', async () => {
    const { unmount } = await draw(account());
    fireEvent.click(screen.getByRole('button', { name: 'Show all 6' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sort: default' }));
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Sector' })).toBeNull();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Z to A' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ticker' }));
    expect(screen.getByRole('button', { name: 'Sort: ticker, Z to A' })).toBeTruthy();
    expect(rows()[0]!.textContent).toContain('FFFF');
    unmount();
    await draw(account([ticker('AAAA', { sector: 'Energy' }), ...SYMBOLS.slice(1).map((symbol) => ticker(symbol))]));
    fireEvent.click(screen.getByRole('button', { name: 'Show all 6' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sort: default' }));
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sector' })).toBeTruthy();
  });
});

describe('the other settings', () => {
  const links = () => within(screen.getByRole('region', { name: 'More settings' })).getAllByRole('link');

  it('are one tap away, with the theme in use', async () => {
    await draw(account());
    expect(links().map((link) => link.getAttribute('href'))).toEqual(['/settings/rules', '/account/appearance', '/account', '/data']);
    expect(links()[1]!.textContent).toMatch(/Appearance.*(Light|Dark)/);
  });

  it('stay when the list could not be read, which says so and when, with no count or search', async () => {
    await draw(account([], { unavailable: true, signals: [] }));
    expect(screen.getByText('The scan list could not be read just now.')).toBeTruthy();
    expect(screen.getByText('Nothing has changed.')).toBeTruthy();
    expect(document.querySelector('time')?.getAttribute('datetime')).toBe(READ_AT);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(links()).toHaveLength(4);
    expect(screen.queryByLabelText('Find a name')).toBeNull();
    expect(document.body.textContent).not.toMatch(/\b0 ?names?\b/);
  });

  it('keep 0 for a read that really returned no names', async () => {
    await draw(account([]));
    expect(count().textContent).toContain('Lyra scans0names');
    expect(screen.queryByText('The scan list could not be read just now.')).toBeNull();
    expect(screen.getByText('No names to show right now.')).toBeTruthy();
  });
});
