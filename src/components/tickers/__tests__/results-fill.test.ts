/**
 * The results row fills by itself. The stock page shows only the quarters already kept, and until 25 Dec 2026 nothing
 * on it read them: a name no one had opened on Company figures or More about had no row, however long it waited.
 * The company, its figures and SEC's answers are made up.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createElement, type FunctionComponent } from 'react';
import { renderToPipeableStream, renderToStaticMarkup } from 'react-dom/server';
import { Writable } from 'node:stream';
import { readNewRows, readRowsWithResults, resultsMayCome } from '@/components/tickers/read-new';
import { SourcedSourceLine } from '@/components/tickers/SourcedSourceLine';
import { WhatIsNew } from '@/components/tickers/WhatIsNew';
import { SCANNED_NAMES } from '@/lib/sec/names';
import { keptQuarters, refreshQuarters } from '@/lib/sec/read';

const mocks = vi.hoisted(() => ({ kept: new Map<string, unknown>(), later: [] as (() => Promise<unknown>)[], down: false, database: null as Promise<void> | null, secondLook: null as null | 'throws' | 'in part' }));
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => (mocks.down ? null : mocks.kept.get(key) ?? null),
  cacheSet: async (key: string, value: unknown) => { if (mocks.down) return false; mocks.kept.set(key, value); return true; },
}));
// With `secondLook` set, the first look at the full list finds something older and the second one fails.
vi.mock('@/components/tickers/read-events', async (load) => {
  const real = await load<typeof import('@/components/tickers/read-events')>();
  const older = { items: [{ id: 'an-older-contract' }], failed: [], cut: false } as unknown as Awaited<ReturnType<typeof real.eventsNow>>;
  return {
    ...real,
    readEvents: async (symbol: string) => (mocks.secondLook ? older : real.readEvents(symbol)),
    eventsNow: async (symbol: string) => {
      if (mocks.secondLook === 'throws') throw new Error('down');
      return mocks.secondLook ? { items: [], failed: ['contracts'], cut: false } : real.eventsNow(symbol);
    },
  };
});
vi.mock('next/server', () => ({ after: (work: () => Promise<unknown>) => { mocks.later.push(work); } }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => { await mocks.database; throw new Error('no database'); } }));

const [SYMBOL, SECOND, THIRD, FOURTH] = SCANNED_NAMES.map(([symbol]) => symbol) as [string, string, string, string];
const NOW = Date.parse('2026-12-07T00:00:00Z');
const fact = (start: string, end: string, val: number, filed: string, accn: string) => ({ start, end, val, filed, accn, form: '10-Q', fy: 2026, fp: 'Q3' });
const sec = vi.fn(async (url: string | URL | Request) =>
  Response.json(String(url).endsWith('company_tickers.json')
    ? Object.fromEntries([SYMBOL, SECOND, THIRD, FOURTH].map((ticker) => [ticker, { cik_str: 11, ticker }]))
    : { cik: 11, facts: { 'us-gaap': { Revenues: { units: { USD: [
      fact('2025-07-01', '2025-09-30', 338_000_000, '2025-11-01', '0000000011-25-000003'),
      fact('2026-07-01', '2026-09-30', 412_000_000, '2026-11-01', '0000000011-26-000003'),
    ] } } } } }));

beforeEach(() => {
  mocks.kept.clear();
  mocks.later.length = 0;
  mocks.down = false;
  mocks.database = null;
  mocks.secondLook = null;
  vi.stubGlobal('fetch', sec);
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); sec.mockClear(); });

it('shows on the view after the first, and the first never waits for SEC', async () => {
  expect(await readNewRows(SYMBOL)).toEqual([]);
  expect(sec).not.toHaveBeenCalled();
  for (const work of mocks.later.splice(0)) await work();
  expect(await readNewRows(SYMBOL)).toMatchObject([{ kind: 'results', title: 'Sales up 22% on a year earlier', value: 'US$412m' }]);
  // Read within the day: nothing more is asked for.
  expect(mocks.later).toHaveLength(0);
  vi.setSystemTime(NOW + 25 * 3_600_000);
  expect(await readNewRows(SYMBOL)).toHaveLength(1);
  expect(mocks.later).toHaveLength(1);
});

/** The accounts read and kept while the card still waits for the database, as "How it makes money" does. */
const readAccountsMeanwhile = async () => { await refreshQuarters(SYMBOL); expect(await keptQuarters(SYMBOL)).not.toBeNull(); };

/** The page's card as the server sends it, once every read is back. */
const page = (symbol: string) => new Promise<string>((done, fail) => {
  let html = '';
  const into = new Writable({ write(chunk, _encoding, next) { html += String(chunk); next(); }, final(next) { next(); done(html); } });
  const { pipe } = renderToPipeableStream(createElement(WhatIsNew as unknown as FunctionComponent<{ symbol: string }>, { symbol }), { onAllReady: () => pipe(into), onError: fail });
});

it('shows on the first view too, from the read of the accounts the page makes anyway', async () => {
  expect(await resultsMayCome(SYMBOL)).toBe(true);
  expect(await page(SYMBOL)).toContain('Sales up 22% on a year earlier');
  const asked = sec.mock.calls.length;
  for (const work of mocks.later.splice(0)) await work();
  expect(sec.mock.calls).toHaveLength(asked);
  expect(await resultsMayCome(SYMBOL)).toBe(false);
});

it('ends with Everything older on the first view too, once older quarters came with the results', async () => {
  expect(await page(SYMBOL)).not.toContain('Everything older');
  mocks.kept.clear();
  vi.stubGlobal('fetch', async (url: string | URL | Request) => Response.json(String(url).endsWith('company_tickers.json')
    ? { 0: { cik_str: 11, ticker: SYMBOL } }
    : { cik: 11, facts: { 'us-gaap': { Revenues: { units: { USD: [
      { ...fact('2025-04-01', '2025-06-30', 200_000_000, '2025-08-01', '0000000011-25-000002'), fy: 2025, fp: 'Q2' },
      { ...fact('2025-07-01', '2025-09-30', 338_000_000, '2025-11-01', '0000000011-25-000003'), fy: 2025 },
      { ...fact('2026-04-01', '2026-06-30', 180_000_000, '2026-08-01', '0000000011-26-000002'), fp: 'Q2' },
      fact('2026-07-01', '2026-09-30', 412_000_000, '2026-11-01', '0000000011-26-000003'),
    ] } } } } }));
  const first = await page(SYMBOL);
  expect(first).toContain('Sales up 22% on a year earlier');
  expect(first).not.toContain('Sales down 10% on a year earlier');
  expect(first).toContain('Everything older');
  expect(first).toContain(`href="/tickers/${SYMBOL}/events"`);
});

it.each(['throws', 'in part'] as const)('keeps Everything older when the second look at the full list fails (%s)', async (how) => {
  mocks.secondLook = how;
  const first = await page(SYMBOL);
  expect(first).toContain('Sales up 22% on a year earlier');
  expect(first).toContain('Everything older');
});

it('still shows on a first view whose database answers after SEC has been read', async () => {
  let answer = () => {};
  mocks.database = new Promise((done) => { answer = done; });
  const sent = page(SYMBOL);
  await readAccountsMeanwhile();
  answer();
  expect(await sent).toContain('Sales up 22% on a year earlier');
});

it('names the filings under the page on that first view, though the company has no yearly accounts to name them', async () => {
  // SEC's answer here has quarters only, so nothing but the results row is from a filing.
  const line = async (symbol: string) => renderToStaticMarkup(await SourcedSourceLine({ symbol, readAt: null })).replace(/\s/g, ' ');
  expect(await line(SYMBOL)).toContain('Filings: SEC');
  expect(await line('NOT-SCANNED')).not.toContain('SEC');
});

it('a name outside the scan waits for nothing', async () => {
  expect(await resultsMayCome('NOT-SCANNED')).toBe(false);
  expect(await page('NOT-SCANNED')).toBe('');
  expect(sec).not.toHaveBeenCalled();
});

it('with the shared store down, shows on this view and the next, and SEC is read once', async () => {
  mocks.down = true;
  expect(await readNewRows(SECOND)).toEqual([]);
  expect(await readRowsWithResults(SECOND)).toMatchObject([{ kind: 'results', title: 'Sales up 22% on a year earlier' }]);
  const asked = sec.mock.calls.length;
  expect(asked).toBe(2); // The ticker list and the company's file.
  for (const work of mocks.later.splice(0)) await work();
  expect(await readNewRows(SECOND)).toHaveLength(1);
  expect(await readRowsWithResults(SECOND)).toHaveLength(1);
  expect(sec.mock.calls).toHaveLength(asked);
  // Held as long as the store would have kept it, and read again after a day as before.
  vi.setSystemTime(NOW + 25 * 3_600_000);
  expect(await readNewRows(SECOND)).toHaveLength(1);
  expect(mocks.later).toHaveLength(1);
  vi.setSystemTime(NOW + 8 * 86_400_000);
  expect(await readNewRows(SECOND)).toEqual([]);
});

it('with the store down and SEC not answering, there is no row and the page asks again once an hour at most', async () => {
  mocks.down = true;
  const refused = vi.fn(async () => new Response('', { status: 503 }));
  vi.stubGlobal('fetch', refused);
  expect(await readRowsWithResults(THIRD)).toEqual([]);
  await readNewRows(THIRD);
  await mocks.later.pop()!();
  const asked = refused.mock.calls.length;
  await readNewRows(THIRD);
  await mocks.later.pop()!();
  expect(refused.mock.calls).toHaveLength(asked);
});

it('the store is believed again once it answers', async () => {
  mocks.down = true;
  await readRowsWithResults(FOURTH);
  mocks.down = false;
  mocks.kept.set(`sec:quarters:v1:${FOURTH}`, { readAt: new Date(NOW).toISOString(), cik: 11, quarters: [], newestEnd: null });
  expect(await readNewRows(FOURTH)).toEqual([]);
});
