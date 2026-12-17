/**
 * GET /api/updates/world when the short-lived board is gone: it falls back to the recorded closes,
 * says "empty" only when both are truly empty, and 503 when a read failed and nothing could stand in.
 * Never a read of the market, a refill or a write.
 */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecordedCloses } from '@/lib/world/stored';

const state = vi.hoisted(() => ({
  board: { status: 'empty' } as { status: 'empty' } | { status: 'failed' },
  recorded: { status: 'unconfigured' } as unknown,
  recordedCalls: 0,
}));

vi.mock('@/lib/ratelimit', () => ({ rateLimitShared: async () => ({ allowed: true, remaining: 29, retryAfterSec: 0 }) }));
vi.mock('@/lib/world/fetch', () => ({
  readStoredWorldSnapshot: async () => state.board,
  snapshotFreshUntil: () => new Date(0).toISOString(),
}));
vi.mock('@/lib/world/stored', async (original) => ({
  ...(await original<typeof import('@/lib/world/stored')>()),
  readRecordedCloses: async () => {
    state.recordedCalls += 1;
    return state.recorded as RecordedCloses;
  },
}));

import { toSeries } from '@/lib/world/stored';
import { GET } from '../route';

const request = () => new NextRequest('http://localhost/api/updates/world');
const someCloses = (): RecordedCloses => ({
  status: 'ok',
  series: toSeries([
    { symbol: '^N225', session_date: '2026-12-17', close: 50_000 },
    { symbol: '^N225', session_date: '2026-12-18', close: 48_100 },
  ]),
});

beforeEach(() => {
  state.board = { status: 'empty' };
  state.recorded = { status: 'unconfigured' };
  state.recordedCalls = 0;
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('the route must not fetch anything itself'); }));
});

describe('no board stored', () => {
  it('hands back the recorded closes, each on its own day and never trading', async () => {
    state.recorded = someCloses();
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json();
    expect(body.status).toBe('recorded');
    expect(Object.keys(body.card)).toEqual(['rows']);
    expect(body.card.rows[0]).toMatchObject({ label: 'Asia', index: 'Nikkei 225', change: '-3.8%', trading: false });
    expect(body.card.rows.every((row: { trading: boolean }) => row.trading === false)).toBe(true);
  });

  it('answers empty only when nothing is recorded either', async () => {
    state.recorded = { status: 'ok', series: new Map() };
    expect(await (await GET(request())).json()).toEqual({ ok: true, status: 'empty' });
  });

  it('answers empty on Solo, which has no database to record closes in', async () => {
    expect(await (await GET(request())).json()).toEqual({ ok: true, status: 'empty' });
  });

  it('calls a failed read of the recorded closes a failure, never empty', async () => {
    state.recorded = { status: 'failed' };
    const res = await GET(request());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, reason: 'store_unavailable' });
  });
});

describe('board store not answering', () => {
  it('still shows the recorded closes when they can be read', async () => {
    state.board = { status: 'failed' };
    state.recorded = someCloses();
    expect((await (await GET(request())).json()).status).toBe('recorded');
  });

  it('is a failure when there is nothing to stand in for it', async () => {
    state.board = { status: 'failed' };
    expect((await GET(request())).status).toBe(503);
  });
});
