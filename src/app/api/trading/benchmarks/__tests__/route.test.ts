import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';
import { resetCacheForTests } from '@/lib/cache';
import { GET } from '../route';

/**
 * The benchmark lines must not come from Next's saved fetch, which serves an old answer once more
 * after its window, however old. An answer is kept an hour on Lyra's own clock, and only a real one.
 */
const body = (closes: number[]) => JSON.stringify({ chart: { result: [{ meta: { symbol: 'X', regularMarketPrice: 1 }, timestamp: closes.map((_, i) => i), indicators: { quote: [{ close: closes }] } }] } });
const request = {} as NextRequest;

describe('GET /api/trading/benchmarks', () => {
  beforeEach(() => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
    vi.stubEnv('KV_REST_API_URL', '');
    vi.stubEnv('KV_REST_API_TOKEN', '');
    resetCacheForTests();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    resetCacheForTests();
  });

  it('asks the source with no-store and no revalidate window', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit & { next?: { revalidate?: number } }) => new Response(body([100, 110])));
    vi.stubGlobal('fetch', fetchMock);
    const json = (await (await GET(request)).json()) as { benchmarks: { label: string; points: number[] }[] };
    expect(json.benchmarks.map((b) => b.label)).toEqual(['NASDAQ', 'ASX 200']);
    expect(json.benchmarks[0].points).toEqual([100, 110]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init?.cache).toBe('no-store');
      expect(init?.next?.revalidate).toBeUndefined();
    }
  });

  it('keeps an answer for an hour, says when it was read, then asks again', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-21T02:00:00Z'));
    let closes = [100, 110];
    const fetchMock = vi.fn(async () => new Response(body(closes)));
    vi.stubGlobal('fetch', fetchMock);

    const first = (await (await GET(request)).json()) as { generatedAt: string };
    expect(first.generatedAt).toBe('2026-12-21T02:00:00.000Z');

    closes = [100, 120];
    vi.setSystemTime(new Date('2026-12-21T02:30:00Z'));
    const within = (await (await GET(request)).json()) as { generatedAt: string; benchmarks: { points: number[] }[] };
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(within.benchmarks[0].points).toEqual([100, 110]);
    expect(within.generatedAt).toBe('2026-12-21T02:00:00.000Z');

    vi.setSystemTime(new Date('2026-12-21T03:00:01Z'));
    const after = (await (await GET(request)).json()) as { benchmarks: { points: number[] }[] };
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(after.benchmarks[0].points).toEqual([100, 120]);
  });

  it('does not keep a failed read', async () => {
    let down = true;
    const fetchMock = vi.fn(async () => (down ? new Response('gone', { status: 500 }) : new Response(body([100, 105]))));
    vi.stubGlobal('fetch', fetchMock);
    expect(((await (await GET(request)).json()) as { benchmarks: unknown[] }).benchmarks).toEqual([]);
    down = false;
    expect(((await (await GET(request)).json()) as { benchmarks: unknown[] }).benchmarks).toHaveLength(2);
  });

  it("gives the day each line ends on, on that exchange's own calendar, and passes over a day with no price", async () => {
    const stamps: Record<string, number[]> = {
      // New York's open on 22 and 23 Dec. Sydney's open on 23 and 24 Dec, which is still the evening before in UTC.
      '^IXIC': ['2026-12-22T14:30:00Z', '2026-12-23T14:30:00Z', '2026-12-24T14:30:00Z'].map((at) => Date.parse(at) / 1000),
      '^AXJO': ['2026-12-22T23:00:00Z', '2026-12-23T23:00:00Z', '2026-12-24T23:00:00Z'].map((at) => Date.parse(at) / 1000),
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const symbol = decodeURIComponent(url).includes('^IXIC') ? '^IXIC' : '^AXJO';
      return new Response(JSON.stringify({ chart: { result: [{ meta: { symbol, regularMarketPrice: 1 }, timestamp: stamps[symbol], indicators: { quote: [{ close: [100, 110, null] }] } }] } }));
    }));
    const json = (await (await GET(request)).json()) as { benchmarks: { label: string; to?: string }[] };
    expect(json.benchmarks.map(({ label, to }) => [label, to])).toEqual([['NASDAQ', '2026-12-23'], ['ASX 200', '2026-12-24']]);
  });
});
