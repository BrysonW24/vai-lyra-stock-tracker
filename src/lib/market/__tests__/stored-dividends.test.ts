/** Row 632: the dividends panel reads the nightly stored rows first; the live read is the fall-back. */
import { describe, expect, it, vi } from 'vitest';
import { readActions, readStoredDividends } from '../corporate-actions';

const NOW = Date.parse('2026-12-11T00:00:00Z');
const URL_ = 'https://db.example.test';
const KEY = 'anon-key';
const at = (iso: string) => Date.parse(iso) / 1000;

const rows = (readAt: string) => [
  { ex_date: '2026-03-12', amount: '0.24', currency: 'USD', read_at: readAt },
  { ex_date: '2026-06-11', amount: 0.25, currency: 'USD', read_at: readAt },
];
const splitsChart = { chart: { result: [{ meta: { currency: 'USD', exchangeTimezoneName: 'America/New_York' }, events: { splits: { s: { date: at('2024-06-10T13:30:00Z'), numerator: 10, denominator: 1 } } } }] } };
const liveChart = {
  chart: { result: [{ meta: { currency: 'USD', exchangeTimezoneName: 'America/New_York' }, events: { dividends: { d: { date: at('2026-09-10T13:30:00Z'), amount: 0.3 } } } }] },
};

/** A fetch that answers the stored table with `stored` (or fails it) and the chart with `chartBody` (or fails it). */
function fetcher(stored: unknown[] | 'fail', chartBody: unknown | 'fail') {
  return vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('/rest/v1/dividends')) return stored === 'fail' ? new Response('', { status: 500 }) : new Response(JSON.stringify(stored));
    return chartBody === 'fail' ? new Response('', { status: 500 }) : new Response(JSON.stringify(chartBody));
  });
}

describe('readStoredDividends', () => {
  it('returns the rows oldest first with the newest read time, and asks the table by symbol', async () => {
    const fetchImpl = fetcher(rows('2026-12-10T14:00:00Z'), 'fail');
    const out = await readStoredDividends('NVDA', NOW, fetchImpl, URL_, KEY);
    expect(out).toEqual({
      currency: 'USD',
      dividends: [
        { exDate: '2026-03-12', amount: 0.24 },
        { exDate: '2026-06-11', amount: 0.25 },
      ],
      readAt: '2026-12-10T14:00:00Z',
    });
    expect(String(fetchImpl.mock.calls[0]![0])).toContain('/rest/v1/dividends?select=ex_date,amount,currency,read_at&symbol=eq.NVDA');
  });

  it('is null with no database, no rows, a refused read, or a bad symbol', async () => {
    expect(await readStoredDividends('NVDA', NOW, fetcher([], 'fail'), undefined, undefined)).toBeNull();
    expect(await readStoredDividends('NVDA', NOW, fetcher([], 'fail'), URL_, KEY)).toBeNull();
    expect(await readStoredDividends('NVDA', NOW, fetcher('fail', 'fail'), URL_, KEY)).toBeNull();
    expect(await readStoredDividends('bad symbol', NOW, fetcher(rows('x'), 'fail'), URL_, KEY)).toBeNull();
  });
});

describe('readActions reads stored rows first', () => {
  it('uses a fresh stored read for dividends, with its date, and asks Yahoo only for splits', async () => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', URL_);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', KEY);
    const mod = await import('../corporate-actions');
    const fetchImpl = fetcher(rows('2026-12-10T14:00:00Z'), splitsChart);
    const out = await mod.readActions('FRESH', NOW, fetchImpl);
    expect(out!.source).toBe('stored');
    expect(out!.readAt).toBe('2026-12-10T14:00:00Z');
    expect(out!.dividends.map((d) => d.exDate)).toEqual(['2026-03-12', '2026-06-11']);
    expect(out!.splits).toEqual([{ date: '2024-06-10', factor: 10, label: '10-for-1' }]);
    const chartCalls = fetchImpl.mock.calls.map(([url]) => String(url)).filter((url) => url.includes('finance.yahoo.com'));
    expect(chartCalls).toHaveLength(1);
    expect(chartCalls[0]).toContain('events=splits');
    expect(chartCalls[0]).not.toContain('div');
    vi.unstubAllEnvs();
  });

  it('keeps the stored dividends when the splits read fails, and says splits are unknown', async () => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', URL_);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', KEY);
    const mod = await import('../corporate-actions');
    const out = await mod.readActions('SPLITFAIL', NOW, fetcher(rows('2026-12-10T14:00:00Z'), 'fail'));
    expect(out!.source).toBe('stored');
    expect(out!.dividends).toHaveLength(2);
    expect(out!.splitsKnown).toBe(false);
    vi.unstubAllEnvs();
  });

  it('reads live when there is no stored row, and when the stored read is stale and the live read answers', async () => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', URL_);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', KEY);
    const mod = await import('../corporate-actions');
    const none = await mod.readActions('NOROWS', NOW, fetcher([], liveChart));
    expect(none!.source).toBe('live');
    expect(none!.dividends).toEqual([{ exDate: '2026-09-10', amount: 0.3 }]);

    const stale = await mod.readActions('STALE', NOW, fetcher(rows('2026-11-01T14:00:00Z'), liveChart));
    expect(stale!.source).toBe('live');
    vi.unstubAllEnvs();
  });

  it('falls back to a stale stored read, with its date, when the live read fails; null when both fail', async () => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', URL_);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', KEY);
    const mod = await import('../corporate-actions');
    const old = await mod.readActions('OLDONLY', NOW, fetcher(rows('2026-11-01T14:00:00Z'), 'fail'));
    expect(old!.source).toBe('stored');
    expect(old!.readAt).toBe('2026-11-01T14:00:00Z');
    expect(old!.splitsKnown).toBe(false);
    expect(await mod.readActions('NOTHING', NOW, fetcher([], 'fail'))).toBeNull();
    vi.unstubAllEnvs();
  });
});

describe('without a database', () => {
  it('behaves as before: live only', async () => {
    const out = await readActions('LIVEONLY', NOW, fetcher([], liveChart));
    expect(out!.source).toBe('live');
  });
});
