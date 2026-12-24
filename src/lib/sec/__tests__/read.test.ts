import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => store.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => void store.set(key, structuredClone(value)),
}));

import { SCANNED_NAMES } from '../names';
import { readSecCompany, readSecFundamentals } from '../read';

const NOW = Date.parse('2026-12-07T00:00:00Z');
const FACTS = { facts: { 'us-gaap': { Revenues: { units: { USD: [{ start: '2025-01-01', end: '2025-12-31', val: 1000, filed: '2026-02-03', form: '10-K', fp: 'FY' }] } } } } };
/** Every scanned name but the last has a CIK. */
const TICKERS = Object.fromEntries(SCANNED_NAMES.slice(0, -1).map(([ticker], i) => [i, { cik_str: i + 1, ticker }]));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
/** SEC's company facts carry the company number they are for; each answer here is given the one asked for. */
const numbered = async (url: string, res: Response) => (res.ok ? json({ cik: Number(url.match(/CIK0*(\d+)\.json/)?.[1]), ...((await res.json()) as object) }) : res);
const sec = (facts: (url: string) => Response) =>
  vi.fn(async (url: string | URL | Request, _init?: RequestInit) => (String(url).endsWith('company_tickers.json') ? json(TICKERS) : numbered(String(url), facts(String(url)))));

beforeEach(() => store.clear());

describe('SEC fundamentals', () => {
  it('lists the same names as the scanner', () => {
    const python = readFileSync(join(process.cwd(), 'workers/stock_scanner/universe.py'), 'utf8');
    const scanned = [...python.matchAll(/Ticker\("([A-Z.]+)"/g)].map((match) => match[1]);
    expect(SCANNED_NAMES.map(([symbol]) => symbol)).toEqual(scanned);
  });

  it('declares a User-Agent, reads each company once a day and says which have nothing', async () => {
    const fetchImpl = sec((url) => (url.includes('CIK0000000002') ? json({}, 404) : json(FACTS)));
    const board = await readSecFundamentals({ nowMs: NOW, fetchImpl, spacingMs: 0 });
    expect(board.pending).toBe(0);
    expect(board.rows[0]).toMatchObject({ state: 'ok', figures: { revenue: 1000, periodEnd: '2025-12-31', filed: '2026-02-03' } });
    expect(board.rows[1]!.state).toBe('none');
    expect(board.rows.at(-1)!.state).toBe('none');
    expect((fetchImpl.mock.calls[0]![1]!.headers as Record<string, string>)['User-Agent']).toMatch(/Lyra/);
    const asked = fetchImpl.mock.calls.length;
    await readSecFundamentals({ nowMs: NOW + 3_600_000, fetchImpl, spacingMs: 0 });
    expect(fetchImpl.mock.calls.length).toBe(asked);
  });

  it('stops asking when SEC refuses, and says the read failed', async () => {
    const fetchImpl = sec(() => json({}, 429));
    const board = await readSecFundamentals({ nowMs: NOW, fetchImpl, spacingMs: 0 });
    expect(fetchImpl.mock.calls.length).toBeLessThanOrEqual(5);
    expect(board.rows.filter((row) => row.state === 'failed').length).toBeGreaterThan(50);
    expect(board.rows.some((row) => row.state === 'ok')).toBe(false);
  });

  it('keeps the last reading, under its own date, when a later read fails', async () => {
    await readSecFundamentals({ nowMs: NOW, fetchImpl: sec(() => json(FACTS)), spacingMs: 0 });
    const later = await readSecFundamentals({ nowMs: NOW + 2 * 86_400_000, fetchImpl: sec(() => json({}, 503)), spacingMs: 0 });
    expect(later.rows[0]).toMatchObject({ state: 'ok', readAt: new Date(NOW).toISOString() });
  });

  it('leaves names it had no time for as pending', async () => {
    const board = await readSecFundamentals({ nowMs: NOW, budgetMs: 0, fetchImpl: sec(() => json(FACTS)), spacingMs: 0 });
    expect(board.pending).toBe(SCANNED_NAMES.length);
  });

  it('calls a request cut off by its own budget not yet read, never refused', async () => {
    vi.useFakeTimers();
    try {
      const slow = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        if (String(url).endsWith('company_tickers.json')) return json(TICKERS);
        return new Promise<Response>((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(new Error('aborted'))));
      });
      // The wall clock does not move: only the budget's own abort says time is up.
      vi.spyOn(Date, 'now').mockReturnValue(NOW);
      const reading = readSecFundamentals({ nowMs: NOW, budgetMs: 60, fetchImpl: slow, spacingMs: 0 });
      await vi.advanceTimersByTimeAsync(60);
      const board = await reading;
      expect(board.rows.some((row) => row.state === 'failed')).toBe(false);
      expect(board.pending).toBe(SCANNED_NAMES.length);
    } finally {
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });
});

describe('one company', () => {
  const [first] = SCANNED_NAMES[0]!;

  it('reads only that company, once a day, and leaves the board alone', async () => {
    const fetchImpl = sec(() => json(FACTS));
    expect(await readSecCompany(first.toLowerCase(), { nowMs: NOW, fetchImpl })).toMatchObject({ symbol: first, state: 'ok', figures: { revenue: 1000 } });
    expect(fetchImpl.mock.calls).toHaveLength(2);
    await readSecCompany(first, { nowMs: NOW + 3_600_000, fetchImpl });
    expect(fetchImpl.mock.calls).toHaveLength(2);
    expect(store.has('sec:fundamentals:v1')).toBe(false);
  });

  it('uses the board\'s reading when that is fresh', async () => {
    await readSecFundamentals({ nowMs: NOW, fetchImpl: sec(() => json(FACTS)), spacingMs: 0 });
    const fetchImpl = sec(() => json({}, 500));
    expect((await readSecCompany(first, { nowMs: NOW, fetchImpl }))!.state).toBe('ok');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('says failed when SEC does not answer, none when it has nothing, and null for a name listed outside the US', async () => {
    expect((await readSecCompany(first, { nowMs: NOW, fetchImpl: sec(() => json({}, 503)) }))!.state).toBe('failed');
    expect((await readSecCompany(first, { nowMs: NOW, fetchImpl: sec(() => json({}, 404)) }))!.state).toBe('none');
    const outside = sec(() => json(FACTS));
    for (const symbol of ['CBA.AX', 'SHEL.L', '7203.T']) expect(await readSecCompany(symbol, { nowMs: NOW, fetchImpl: outside })).toBeNull();
    expect(outside).not.toHaveBeenCalled();
  });

  describe('a US name that is not on the built-in list', () => {
    // Made-up tickers. ZZQ files accounts; ZZF is on SEC's list with no accounts, as a fund is; ZZX is not on SEC's list.
    const listed = { 0: { cik_str: 901, ticker: 'ZZQ' }, 1: { cik_str: 902, ticker: 'ZZF' }, 2: { cik_str: 903, ticker: 'ZZC-B' } };
    const answering = () =>
      vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
        const path = String(url);
        if (path.endsWith('company_tickers.json')) return json(listed);
        return path.includes('CIK0000000902') ? json({}, 404) : json({ cik: Number(path.match(/CIK0*(\d+)\.json/)![1]), ...FACTS });
      });

    it('has its own accounts read, once a day, without joining the board', async () => {
      const fetchImpl = answering();
      expect(await readSecCompany('zzq', { nowMs: NOW, fetchImpl })).toMatchObject({ symbol: 'ZZQ', name: 'ZZQ', state: 'ok', cik: 901, figures: { revenue: 1000 } });
      await readSecCompany('ZZQ', { nowMs: NOW + 3_600_000, fetchImpl });
      expect(fetchImpl.mock.calls).toHaveLength(2);
      expect(store.has('sec:fundamentals:v1')).toBe(false);
    });

    it('is asked for under SEC\'s spelling of a share class and named the way it was asked for', async () => {
      const fetchImpl = answering();
      expect(await readSecCompany('ZZC.B', { nowMs: NOW, fetchImpl })).toMatchObject({ symbol: 'ZZC.B', state: 'ok', cik: 903 });
      expect(await readSecCompany('ZZC-B', { nowMs: NOW, fetchImpl })).toMatchObject({ symbol: 'ZZC-B', state: 'ok', cik: 903 });
      expect(fetchImpl.mock.calls).toHaveLength(2);
    });

    it('says SEC has nothing for a fund and for a ticker SEC does not list, and asks again only after a day', async () => {
      const fetchImpl = answering();
      expect(await readSecCompany('ZZF', { nowMs: NOW, fetchImpl })).toMatchObject({ symbol: 'ZZF', state: 'none' });
      expect(await readSecCompany('ZZX', { nowMs: NOW, fetchImpl })).toMatchObject({ symbol: 'ZZX', state: 'none' });
      const calls = fetchImpl.mock.calls.length;
      await readSecCompany('ZZF', { nowMs: NOW + 3_600_000, fetchImpl });
      await readSecCompany('ZZX', { nowMs: NOW + 3_600_000, fetchImpl });
      expect(fetchImpl.mock.calls).toHaveLength(calls);
    });

    it('shows its last reading under its own date when SEC does not answer the next day', async () => {
      await readSecCompany('ZZQ', { nowMs: NOW, fetchImpl: answering() });
      const down = vi.fn(async () => json({}, 503));
      expect(await readSecCompany('ZZQ', { nowMs: NOW + 25 * 3_600_000, fetchImpl: down })).toMatchObject({ state: 'ok', readAt: new Date(NOW).toISOString() });
    });
  });
});
