/**
 * All events asks for a company's results itself when none are kept or they are a day old. The figures and SEC's answers
 * are made up. Each test has a company of its own, since a server holds on to what it has read.
 */
import { createElement } from 'react';
import { renderToPipeableStream } from 'react-dom/server';
import { Writable } from 'node:stream';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EventsOnPage } from '@/components/tickers/EventsOnPage';
import { eventsFor, type EventsRead } from '@/components/tickers/read-events';
import { SCANNED_NAMES } from '@/lib/sec/names';

// The shared store: `saves` is off unless a test turns it on, so a server has only what it read itself.
const store = vi.hoisted(() => ({ kept: new Map<string, unknown>(), saves: false }));
vi.mock('@/lib/cache', () => {
  const get = async (key: string) => store.kept.get(key) ?? null;
  return { cacheGet: get, cacheGetOrThrow: get, cacheSet: async (key: string, value: unknown) => { if (store.saves) store.kept.set(key, value); return store.saves; } };
});
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => null }));

const NAMES = SCANNED_NAMES.map(([symbol]) => symbol);
const name = (n: number): string => NAMES[n]!;
const NOW = Date.parse('2026-12-07T00:00:00Z');
const DAY = 86_400_000;
const RESULTS = 'Sales up 22% on a year earlier';
const fact = (start: string, end: string, val: number, filed: string, accn: string) => ({ start, end, val, filed, accn, form: '10-Q', fy: 2026, fp: 'Q3' });
const ACCOUNTS = { cik: 11, facts: { 'us-gaap': { Revenues: { units: { USD: [
  fact('2025-07-01', '2025-09-30', 338_000_000, '2025-11-01', '0000000011-25-000003'),
  fact('2026-07-01', '2026-09-30', 412_000_000, '2026-11-01', '0000000011-26-000003'),
] } } } } };

const file = vi.fn<() => Promise<Response>>();
const answers = async () => Response.json(ACCOUNTS);
const down = async () => new Response('', { status: 500 });

beforeEach(() => {
  file.mockReset();
  store.kept.clear();
  store.saves = false;
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.stubGlobal('fetch', async (url: string | URL | Request) =>
    String(url).endsWith('company_tickers.json') ? Response.json(Object.fromEntries(NAMES.map((ticker) => [ticker, { cik_str: 11, ticker }]))) : file());
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** What the page's own first look gives: one contract, and whatever results this server holds. */
async function firstLook(symbol: string): Promise<EventsRead> {
  const read = await eventsFor(null, symbol, new Date());
  const contract = { id: 'contract:1', kind: 'contract', title: 'Warehouse robots', meta: 'Contract', href: 'https://www.usaspending.gov/award/1', day: '2026-01-15', dated: null } as EventsRead['items'][number];
  return { ...read, items: [...read.items, contract], failed: read.failed.filter((kind) => kind === 'results') };
}

/** The page as the server sends it: `first` before the results are back, `whole` once every read is done. */
async function open(symbol: string, when: 'first' | 'whole' = 'whole'): Promise<string> {
  const events = await firstLook(symbol);
  return new Promise((done, fail) => {
    let html = '';
    const into = new Writable({ write(chunk, _encoding, next) { html += String(chunk); next(); }, final(next) { next(); done(html); } });
    const send = () => { stream.pipe(into); if (when === 'first') done(html); };
    const stream = renderToPipeableStream(createElement('div', null, createElement(EventsOnPage, { symbol, events })), { ...(when === 'first' ? { onShellReady: send } : { onAllReady: send }), onError: fail });
  });
}

it('reads the results itself when none are kept, and asks nothing more within the day', async () => {
  file.mockImplementation(answers);
  const html = await open(name(0));
  expect(html).toContain(RESULTS);
  expect(html).toContain('Warehouse robots');
  expect(html).not.toContain('did not load');
  expect(await open(name(0))).toContain(RESULTS);
  expect(file).toHaveBeenCalledTimes(1);
});

it('shows the other rows while the results are still being read', async () => {
  let answer = () => {};
  file.mockImplementation(() => new Promise((done) => { answer = () => done(Response.json(ACCOUNTS)); }));
  const html = await open(name(1), 'first');
  expect(html).toContain('Warehouse robots');
  expect(html).toContain('Reading the latest results.');
  expect(html).not.toContain('did not load');
  answer();
});

it('says results are missing when there is no answer and none are kept, and the next try asks again', async () => {
  file.mockImplementation(down);
  const html = await open(name(2));
  expect(html).toContain('Results did not load.');
  expect(html).toContain('Try again');
  expect(html).toContain('Warehouse robots');
  file.mockImplementation(answers);
  const next = await open(name(2));
  expect(next).toContain(RESULTS);
  expect(next).not.toContain('did not load');
});

it('shows the last results with the day they were read when there is no newer answer', async () => {
  file.mockImplementation(answers);
  await open(name(3));
  vi.setSystemTime(NOW + 2 * DAY);
  file.mockImplementation(down);
  const html = (await open(name(3))).replace(/\u00a0/g, ' ');
  expect(html).toContain(RESULTS);
  expect(html).toContain('The newest results did not load.');
  expect(html).toContain('The results here were read on 7 Dec.');
  expect(html).toContain('Try again');
  file.mockImplementation(answers);
  expect(await open(name(3))).not.toContain('did not load');
});

it('does not call results missing for a company SEC holds no accounts for', async () => {
  file.mockImplementation(async () => new Response('', { status: 404 }));
  const html = await open(name(4));
  expect(html).toContain('Warehouse robots');
  expect(html).not.toContain('did not load');
  // That answer is over a day old and SEC does not answer now: not known any more.
  vi.setSystemTime(NOW + 2 * DAY);
  file.mockImplementation(down);
  expect(await open(name(4))).toContain('Results did not load.');
});

it('says nothing about the day of results it does not show', async () => {
  // Yearly accounts only, so there is no quarter to list.
  file.mockImplementation(async () => Response.json({ cik: 11, facts: { 'us-gaap': { Revenues: { units: { USD: [] } } } } }));
  expect(await open(name(5))).not.toContain('did not load');
  vi.setSystemTime(NOW + 2 * DAY);
  file.mockImplementation(down);
  const html = await open(name(5));
  expect(html).toContain('Results did not load.');
  expect(html).not.toContain('were read on');
});

it('asks again when the quarters are old, though the yearly figures were read today', async () => {
  file.mockImplementation(answers);
  await open(name(6));
  vi.setSystemTime(NOW + 2 * DAY);
  store.kept.set('sec:fundamentals:v1', { [name(6)]: { readAt: new Date().toISOString(), cik: 11, figures: { periodEnd: '2025-12-31' } } });
  const html = await open(name(6));
  expect(file).toHaveBeenCalledTimes(2);
  expect(html).toContain(RESULTS);
  expect(html).not.toContain('did not load');
});

it('keeps its own newer results when the store only has old ones and saves nothing new', async () => {
  file.mockImplementation(answers);
  store.saves = true;
  await open(name(7));
  store.saves = false;
  vi.setSystemTime(NOW + 2 * DAY);
  for (let view = 0; view < 3; view += 1) {
    const html = await open(name(7));
    expect(html).toContain(RESULTS);
    expect(html).not.toContain('did not load');
  }
  expect(file).toHaveBeenCalledTimes(2);
});

// Last in the file: this server remembers the refusal for ten minutes.
it('leaves SEC alone for ten minutes after a refusal, then asks again', async () => {
  file.mockImplementation(async () => new Response('', { status: 403 }));
  expect(await open(name(8))).toContain('Results did not load.');
  file.mockImplementation(answers);
  expect(await open(name(8))).toContain('Results did not load.');
  expect(file).toHaveBeenCalledTimes(1);
  vi.setSystemTime(NOW + 11 * 60_000);
  expect(await open(name(8))).toContain(RESULTS);
});
