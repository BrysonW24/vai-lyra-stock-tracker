/**
 * GET /api/updates/world - Home's World markets card reads the board the store already holds, and
 * nothing else. An empty store answers "empty" and never sets off a read of the board (no Yahoo call,
 * no refill, no write); a store that does not answer is a failure, never "empty".
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorldSnapshot } from '@/lib/world/compute';

const limit = vi.hoisted(() => ({ allowed: true }));
vi.mock('@/lib/ratelimit', () => ({
  rateLimitShared: async () => (limit.allowed ? { allowed: true, remaining: 29, retryAfterSec: 0 } : { allowed: false, remaining: 0, retryAfterSec: 30 }),
}));

import { cacheGet } from '@/lib/cache';
import { sessionLabel } from '@/lib/world/text';
import { GET } from '../route';

const UPSTASH = 'https://store.example.upstash.io';
const request = () => new NextRequest('http://localhost/api/updates/world');

function move(label: string, region: string, kind: string, session: string, change1d: number | null) {
  return { symbol: label, label, region, market: region, kind, tech: false, smallCap: false, last: 100, session, trading: false, unit: 'percent', change1d, change5d: 1, change20d: 1, fromHigh: null, flags: [] };
}

function board(): WorldSnapshot {
  const regions = [
    { region: 'asia', label: 'Asia', session: '2026-12-17', trading: false, moves: [move('Nikkei 225', 'asia', 'index', '2026-12-17', -3.8)] },
    { region: 'europe', label: 'Europe', session: '2026-12-17', trading: false, moves: [move('STOXX 600', 'europe', 'index', '2026-12-17', -0.6)] },
    { region: 'us', label: 'United States', session: '2026-12-17', trading: false, moves: [move('S&P 500', 'us', 'index', '2026-12-17', 0.3), move('Nasdaq 100', 'us', 'index', '2026-12-16', 0.5), move('Apple', 'us', 'stock', '2026-12-17', 1.2)] },
    { region: 'australia', label: 'Australia', session: '2026-12-18', trading: true, moves: [move('ASX 200', 'australia', 'index', '2026-12-18', -2.4)] },
    { region: 'macro', label: 'Macro', session: '2026-12-17', trading: false, moves: [move('VIX', 'macro', 'volatility', '2026-12-17', 12)] },
  ];
  return { asOf: '2026-12-17T21:05:00.000Z', moves: regions.flatMap((r) => r.moves), missing: [], regions, techPulse: { level: 'unknown' }, notable: [] } as unknown as WorldSnapshot;
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  limit.allowed = true;
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('with the shared store', () => {
  beforeEach(() => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', UPSTASH);
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'token');
  });

  it('answers empty when nothing is stored, with one store read and no read of the board', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ result: null })));
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, status: 'empty' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(UPSTASH);
    const command = JSON.parse(String(init.body)) as string[];
    expect(command[0]).toBe('GET');
    expect(command[1]).toMatch(/world:v2:snapshot$/);
  });

  it('calls a store that did not answer a failure, never empty', async () => {
    fetchMock.mockRejectedValue(new Error('store down'));
    const res = await GET(request());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, reason: 'store_unavailable' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('calls an entry that is not a board a failure, never empty', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ result: '{"not":"a board"' })));
    expect((await GET(request())).status).toBe(503);
  });

  it('hands back the stored board as one index per region, without the macro gauges', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ result: JSON.stringify(board()) })));
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json();
    expect(body.status).toBe('stored');
    expect(Object.keys(body.card).sort()).toEqual(['asOf', 'freshUntil', 'rows']);
    expect(body.card.asOf).toBe('2026-12-17T21:05:00.000Z');
    // The Updates board's own day label, so the two say the same day the same way.
    const CLOSE = `${sessionLabel('2026-12-17')} close`;
    expect(body.card.rows.map((row: { label: string; index: string; change: string; trading: boolean; day: string }) => [row.label, row.index, row.change, row.trading, row.day])).toEqual([
      ['Asia', 'Nikkei 225', '-3.8%', false, CLOSE],
      ['Europe', 'STOXX 600', '-0.6%', false, CLOSE],
      ['United States', 'S&P 500', '+0.3%', false, CLOSE],
      ['Australia', 'ASX 200', '-2.4%', true, `${sessionLabel('2026-12-18')} session`],
    ]);
    // A tile opens the rest of its region: its other indexes with their own days, and no company.
    expect(body.card.rows.map((row: { rest: { name: string; session: string }[] }) => row.rest.map((index) => `${index.name} ${index.session}`))).toEqual([[], [], ['Nasdaq 100 2026-12-16'], []]);
    // A partial board is fresh for one minute, the window after which Updates reads it again.
    expect(body.card.freshUntil).toBe('2026-12-17T21:06:00.000Z');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('is rate limited', async () => {
    limit.allowed = false;
    const res = await GET(request());
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('30');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('with no shared store', () => {
  beforeEach(() => {
    for (const name of ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL', 'KV_REST_API_TOKEN']) vi.stubEnv(name, '');
  });

  it('answers empty from an empty in-process copy, never reads the board and writes nothing', async () => {
    const res = await GET(request());
    expect(await res.json()).toEqual({ ok: true, status: 'empty' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await cacheGet('world:v2:snapshot')).toBeNull();
  });
});
