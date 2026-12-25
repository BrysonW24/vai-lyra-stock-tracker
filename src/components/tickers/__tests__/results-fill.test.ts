/**
 * The results row fills by itself. The stock page shows only the quarters already kept, and until 25 Dec 2026 nothing
 * on it read them: a name no one had opened on Company figures or More about had no row, however long it waited.
 * The company, its figures and SEC's answers are made up.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readNewRows } from '@/components/tickers/read-new';
import { SCANNED_NAMES } from '@/lib/sec/names';

const mocks = vi.hoisted(() => ({ kept: new Map<string, unknown>(), later: [] as (() => Promise<unknown>)[] }));
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => mocks.kept.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => { mocks.kept.set(key, value); return true; },
}));
vi.mock('next/server', () => ({ after: (work: () => Promise<unknown>) => { mocks.later.push(work); } }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => { throw new Error('no database'); } }));

const SYMBOL = SCANNED_NAMES[0]![0];
const NOW = Date.parse('2026-12-07T00:00:00Z');
const fact = (start: string, end: string, val: number, filed: string, accn: string) => ({ start, end, val, filed, accn, form: '10-Q', fy: 2026, fp: 'Q3' });
const sec = vi.fn(async (url: string | URL | Request) =>
  Response.json(String(url).endsWith('company_tickers.json')
    ? { 0: { cik_str: 11, ticker: SYMBOL } }
    : { cik: 11, facts: { 'us-gaap': { Revenues: { units: { USD: [
      fact('2025-07-01', '2025-09-30', 338_000_000, '2025-11-01', '0000000011-25-000003'),
      fact('2026-07-01', '2026-09-30', 412_000_000, '2026-11-01', '0000000011-26-000003'),
    ] } } } } }));

beforeEach(() => {
  mocks.kept.clear();
  mocks.later.length = 0;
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
