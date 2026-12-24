/**
 * GET /api/updates/world/lines: the small line on a region tile is the index's recorded closes, or
 * nothing. Never a made-up line, never an index the card cannot show.
 */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecordedCloses } from '@/lib/world/stored';

const state = vi.hoisted(() => ({ recorded: { status: 'unconfigured' } as unknown, asked: [] as { symbols: readonly string[]; windowDays: unknown }[], allowed: true }));

vi.mock('@/lib/ratelimit', () => ({ rateLimitShared: async () => ({ allowed: state.allowed, remaining: 0, retryAfterSec: 7 }) }));
vi.mock('@/lib/world/stored', async (original) => ({
  ...(await original<typeof import('@/lib/world/stored')>()),
  readRecordedCloses: async (symbols: readonly string[], _now: unknown, _fetch: unknown, _url: unknown, _key: unknown, windowDays: unknown) => {
    state.asked.push({ symbols, windowDays });
    return state.recorded as RecordedCloses;
  },
}));

import { toSeries } from '@/lib/world/stored';
import { GET } from '../route';

const request = (symbols: string) => new NextRequest(`http://localhost/api/updates/world/lines?symbols=${encodeURIComponent(symbols)}`);
/** `count` weekdays of closes ending Wed 23 Dec 2026, rising by one a day. */
function closes(symbol: string, count: number) {
  const rows: { symbol: string; session_date: string; close: number }[] = [];
  const day = new Date('2026-12-23T12:00:00Z');
  while (rows.length < count) {
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) rows.unshift({ symbol, session_date: day.toISOString().slice(0, 10), close: 1000 - rows.length });
    day.setUTCDate(day.getUTCDate() - 1);
  }
  return rows;
}

beforeEach(() => {
  state.recorded = { status: 'unconfigured' };
  state.asked = [];
  state.allowed = true;
});

describe('GET /api/updates/world/lines', () => {
  it('answers the last 30 recorded closes of each index asked, oldest first, with the days they span', async () => {
    state.recorded = { status: 'ok', series: toSeries([...closes('^N225', 34), ...closes('^AXJO', 5)]) };
    const body = await (await GET(request('^N225,^AXJO'))).json();
    expect(body.status).toBe('ok');
    expect(body.lines['^N225'].closes).toHaveLength(30);
    expect(body.lines['^N225'].closes.at(-1)).toBe(1000);
    expect(body.lines['^N225'].closes[0]).toBe(971);
    expect(body.lines['^N225'].to).toBe('2026-12-23');
    expect(body.lines['^AXJO'].closes).toEqual([996, 997, 998, 999, 1000]);
    expect(body.lines['^AXJO'].from).toBe('2026-12-17');
    // Asked once, for those two alone, far enough back to hold 30 sessions.
    expect(state.asked).toEqual([{ symbols: ['^AXJO', '^N225'], windowDays: 50 }]);
  });

  it('answers null, not a line, for an index with fewer than two closes recorded', async () => {
    state.recorded = { status: 'ok', series: toSeries(closes('^N225', 6)) };
    const body = await (await GET(request('^N225,^STOXX'))).json();
    expect(body.lines['^STOXX']).toBeNull();
    expect(body.lines['^N225'].closes).toHaveLength(6);
  });

  it('says there is no database to hold closes, and says so apart from a failed read', async () => {
    expect(await (await GET(request('^GSPC'))).json()).toEqual({ ok: true, status: 'unconfigured' });
    state.recorded = { status: 'failed' };
    const failed = await GET(request('^GSPC'));
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({ ok: false, reason: 'store_unavailable' });
  });

  it('refuses a symbol the card cannot show, more than four, or none, before any read', async () => {
    for (const symbols of ['', 'NVDA', '^GSPC,NVDA', '^GSPC,^NDX,^DJI,^AXJO,^N225']) {
      expect((await GET(request(symbols))).status).toBe(400);
    }
    expect(state.asked).toEqual([]);
  });

  it('is rate limited', async () => {
    state.allowed = false;
    const response = await GET(request('^GSPC'));
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('7');
    expect(state.asked).toEqual([]);
  });
});
