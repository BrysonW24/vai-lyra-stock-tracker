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

// Nothing is ever kept between servers here: only what this one has read itself.
vi.mock('@/lib/cache', () => ({ cacheGet: async () => null, cacheGetOrThrow: async () => null, cacheSet: async () => false }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => null }));

const NAMES = SCANNED_NAMES.slice(0, 5).map(([symbol]) => symbol) as [string, string, string, string, string];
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
    const stream = renderToPipeableStream(createElement(EventsOnPage, { symbol, events }), { ...(when === 'first' ? { onShellReady: send } : { onAllReady: send }), onError: fail });
  });
}

it('reads the results itself when none are kept, and asks nothing more within the day', async () => {
  file.mockImplementation(answers);
  const html = await open(NAMES[0]);
  expect(html).toContain(RESULTS);
  expect(html).toContain('Warehouse robots');
  expect(html).not.toContain('did not load');
  expect(await open(NAMES[0])).toContain(RESULTS);
  expect(file).toHaveBeenCalledTimes(1);
});

it('shows the other rows while the results are still being read', async () => {
  let answer = () => {};
  file.mockImplementation(() => new Promise((done) => { answer = () => done(Response.json(ACCOUNTS)); }));
  const html = await open(NAMES[1], 'first');
  expect(html).toContain('Warehouse robots');
  expect(html).toContain('Reading the latest results.');
  expect(html).not.toContain('did not load');
  answer();
});

it('says results are missing when there is no answer and none are kept, and the next try asks again', async () => {
  file.mockImplementation(down);
  const html = await open(NAMES[2]);
  expect(html).toContain('Results did not load.');
  expect(html).toContain('Try again');
  expect(html).toContain('Warehouse robots');
  file.mockImplementation(answers);
  const next = await open(NAMES[2]);
  expect(next).toContain(RESULTS);
  expect(next).not.toContain('did not load');
});

it('shows the last results with the day they were read when there is no newer answer', async () => {
  file.mockImplementation(answers);
  await open(NAMES[3]);
  vi.setSystemTime(NOW + 2 * DAY);
  file.mockImplementation(down);
  const html = (await open(NAMES[3])).replace(/\u00a0/g, ' ');
  expect(html).toContain(RESULTS);
  expect(html).toContain('The newest results did not load.');
  expect(html).toContain('The results here were read on 7 Dec.');
  expect(html).toContain('Try again');
  file.mockImplementation(answers);
  expect(await open(NAMES[3])).not.toContain('did not load');
});

it('does not call results missing for a company SEC holds no accounts for', async () => {
  file.mockImplementation(async () => new Response('', { status: 404 }));
  const html = await open(NAMES[4]);
  expect(html).toContain('Warehouse robots');
  expect(html).not.toContain('did not load');
});
