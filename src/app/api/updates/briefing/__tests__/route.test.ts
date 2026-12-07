/**
 * GET /api/updates/briefing - what the writer asks before it researches: whether tonight already
 * has its briefing, and which sources the last week's briefings cited (so no page is written up
 * twice). Public news metadata only; nothing about any reader.
 */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredBriefing } from '@/lib/updates/store';

const state = vi.hoisted(() => ({ available: true, allowed: true, briefings: new Map<string, StoredBriefing>() }));

vi.mock('@/lib/ratelimit', () => ({
  rateLimitShared: async () => (state.allowed ? { allowed: true, remaining: 29, retryAfterSec: 0 } : { allowed: false, remaining: 0, retryAfterSec: 30 }),
}));

vi.mock('@/lib/updates/store', async () => {
  const actual = await vi.importActual<typeof import('@/lib/updates/store')>('@/lib/updates/store');
  const dates = () => [...state.briefings.keys()].sort((a, b) => (a < b ? 1 : -1));
  return {
    ...actual,
    updatesAvailable: () => state.available,
    listBriefingDates: async () => {
      if (!state.available) throw new actual.StoreUnavailableError();
      return dates();
    },
    loadBriefing: async (date: string) => state.briefings.get(date) ?? null,
    loadRecentBriefings: async (limit: number) => dates().slice(0, limit).map((date) => state.briefings.get(date)!),
  };
});

import { GET } from '../route';

function stored(date: string, urls: string[]): StoredBriefing {
  return {
    kind: 'briefing',
    date,
    publishedAt: `${date}T09:40:00.000Z`,
    payload: { date, items: urls.map((url, i) => ({ headline: `Story ${i} on ${date}`, sources: [{ label: 'Wire', url }] })) },
  };
}

async function get(query = ''): Promise<Record<string, unknown>> {
  const response = await GET(new NextRequest(`http://localhost/api/updates/briefing${query}`, { headers: { 'x-forwarded-for': '203.0.113.9' } }));
  return { status: response.status, ...((await response.json()) as Record<string, unknown>) };
}

describe('GET /api/updates/briefing', () => {
  beforeEach(() => {
    state.available = true;
    state.allowed = true;
    state.briefings.clear();
  });

  it('says whether the date has its briefing, and which sources the last seven days cited', async () => {
    state.briefings.set('2026-11-18', stored('2026-11-18', ['https://a.example/1', 'https://b.example/2']));
    state.briefings.set('2026-11-12', stored('2026-11-12', ['https://c.example/3']));
    state.briefings.set('2026-11-01', stored('2026-11-01', ['https://old.example/too-old']));
    const result = await get('?date=2026-11-19');
    expect(result).toMatchObject({ status: 200, ok: true, date: '2026-11-19', published: false, latest: '2026-11-18' });
    expect(result.covered).toEqual(['https://a.example/1', 'https://b.example/2', 'https://c.example/3']);
    expect(result.headlines).toEqual(['Story 0 on 2026-11-18 (2026-11-18)', 'Story 1 on 2026-11-18 (2026-11-18)', 'Story 0 on 2026-11-12 (2026-11-12)']);
    expect(await get('?date=2026-11-18')).toMatchObject({ published: true });
  });

  it('answers an empty store plainly', async () => {
    expect(await get('?date=2026-11-19')).toEqual({ status: 200, ok: true, date: '2026-11-19', published: false, latest: null, covered: [], headlines: [] });
  });

  it('refuses a date that is not one', async () => {
    expect(await get('?date=tonight')).toMatchObject({ status: 400, reason: 'bad_request' });
  });

  it('is rate limited per caller, and says plainly when updates are not switched on', async () => {
    state.allowed = false;
    expect(await get('?date=2026-11-19')).toMatchObject({ status: 429, reason: 'rate_limited' });
    state.allowed = true;
    state.available = false;
    expect(await get('?date=2026-11-19')).toMatchObject({ status: 503, reason: 'not_configured' });
  });
});
