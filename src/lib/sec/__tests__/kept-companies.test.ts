import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
/** The shared store takes nothing and gives nothing back. */
let down = false;
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => (down ? null : store.get(key) ?? null),
  cacheSet: async (key: string, value: unknown) => {
    if (down) return false;
    store.set(key, structuredClone(value));
    return true;
  },
}));

import { keptCompanies, refreshCompanies } from '../read';

const NOW = Date.parse('2026-12-07T00:00:00Z');
const NAMES = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF'];
const TICKERS = Object.fromEntries(NAMES.map((ticker, i) => [i, { cik_str: i + 1, ticker }]));
const FACTS = { facts: { 'us-gaap': { Revenues: { units: { USD: [{ start: '2025-01-01', end: '2025-12-31', val: 1000, filed: '2026-02-03', form: '10-K', fp: 'FY' }] } } } } };
const sec = (status = 200) =>
  vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
    const at = String(url);
    if (at.endsWith('company_tickers.json')) return new Response(JSON.stringify(TICKERS));
    return new Response(JSON.stringify({ cik: Number(at.match(/CIK0*(\d+)\.json/)?.[1]), ...FACTS }), { status });
  });
const files = (fetchImpl: ReturnType<typeof sec>) => fetchImpl.mock.calls.filter(([url]) => String(url).includes('companyfacts')).length;

beforeEach(() => {
  store.clear();
  down = false;
});

describe('the accounts kept for a list of holdings', () => {
  it('says which are not read yet and which the SEC does not cover, asking nothing', async () => {
    expect(await keptCompanies(['AAA', 'CBA.AX'])).toEqual({ AAA: undefined, 'CBA.AX': null });
  });

  it('reads four a view, and the next few on the next view', async () => {
    const fetchImpl = sec();
    await refreshCompanies([...NAMES, 'CBA.AX'], { nowMs: NOW, fetchImpl });
    expect(files(fetchImpl)).toBe(4);
    const kept = await keptCompanies(NAMES);
    expect(NAMES.filter((name) => kept[name]?.figures)).toEqual(['AAA', 'BBB', 'CCC', 'DDD']);
    await refreshCompanies(NAMES, { nowMs: NOW, fetchImpl });
    expect(files(fetchImpl)).toBe(6);
    await refreshCompanies(NAMES, { nowMs: NOW, fetchImpl });
    expect(files(fetchImpl)).toBe(6);
  });

  it('stops at the first refusal, and the next view asks nothing until the pause is over', async () => {
    for (const status of [403, 429]) {
      store.clear();
      const fetchImpl = sec(status);
      await refreshCompanies(NAMES, { nowMs: NOW, fetchImpl });
      expect(files(fetchImpl)).toBe(1);
      const asked = fetchImpl.mock.calls.length;
      await refreshCompanies(NAMES, { nowMs: NOW, fetchImpl });
      expect(fetchImpl.mock.calls.length).toBe(asked);
      store.delete('sec:refused:v1');
      await refreshCompanies(NAMES, { nowMs: NOW, fetchImpl });
      expect(files(fetchImpl)).toBe(2);
    }
  });

  describe('with the store down', () => {
    /** A server that has just started: it holds nothing of its own yet. */
    const started = async () => {
      vi.resetModules();
      down = true;
      return import('../read');
    };

    it('stops at the first refusal, and the next view asks nothing', async () => {
      for (const status of [403, 429]) {
        const server = await started();
        const fetchImpl = sec(status);
        await server.refreshCompanies(NAMES, { nowMs: NOW, fetchImpl });
        expect(files(fetchImpl)).toBe(1);
        const asked = fetchImpl.mock.calls.length;
        await server.refreshCompanies(NAMES, { nowMs: NOW, fetchImpl });
        expect(fetchImpl.mock.calls.length).toBe(asked);
      }
    });

    it('keeps the companies it read, and never reads one twice', async () => {
      const server = await started();
      const fetchImpl = sec();
      for (const total of [4, 6, 6]) {
        await server.refreshCompanies(NAMES, { nowMs: NOW, fetchImpl });
        expect(files(fetchImpl)).toBe(total);
      }
      const kept = await server.keptCompanies(NAMES);
      expect(NAMES.filter((name) => kept[name]?.figures)).toEqual(NAMES);
    });

    it('does not ask again within the hour for one SEC has no file for, or did not answer about', async () => {
      for (const status of [404, 503]) {
        const server = await started();
        const fetchImpl = sec(status);
        for (const total of [4, 6, 6]) {
          await server.refreshCompanies(NAMES, { nowMs: NOW, fetchImpl });
          expect(files(fetchImpl)).toBe(total);
        }
      }
    });
  });

  it('stops when the list of companies itself is refused', async () => {
    const fetchImpl = vi.fn(async () => new Response('', { status: 403 }));
    await refreshCompanies(NAMES, { nowMs: NOW, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('does not ask again on every view when SEC does not answer', async () => {
    const fetchImpl = sec(503);
    await refreshCompanies(['AAA'], { nowMs: NOW, fetchImpl });
    await refreshCompanies(['AAA'], { nowMs: NOW, fetchImpl });
    expect(files(fetchImpl)).toBe(1);
    expect(await keptCompanies(['AAA'])).toEqual({ AAA: undefined });
  });
});
