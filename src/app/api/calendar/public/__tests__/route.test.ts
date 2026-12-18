/**
 * GET /api/calendar/public (founder, 18 Dec: "Yes, show it"): main's public event rows for Solo. Each event carries
 * its public fields only, whatever the read held; the route is rate limited per IP and cacheable; a failed read is a
 * 503 and a deploy with no database serves nothing, never the sample set.
 */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CalendarEvent } from '@/lib/calendar';
import type { CalendarDataset } from '@/lib/calendar-live';

const state = vi.hoisted(() => ({
  allowed: true,
  read: null as CalendarDataset | null,
  reads: 0,
  limitedOn: [] as string[],
}));

vi.mock('@/lib/ratelimit', () => ({
  rateLimitShared: async (key: string) => {
    state.limitedOn.push(key);
    return state.allowed ? { allowed: true, remaining: 29, retryAfterSec: 0 } : { allowed: false, remaining: 0, retryAfterSec: 42 };
  },
}));
vi.mock('@/lib/calendar-live', () => ({
  readPublicCalendarRows: async () => {
    state.reads += 1;
    return state.read;
  },
}));

import { GET } from '../route';

const request = () => new NextRequest('http://localhost/api/calendar/public', { headers: { 'x-forwarded-for': '203.0.113.9' } });

// A row as a read might hold it, with fields that must never leave main: who follows it, and an account's own marks.
const stored = {
  id: 'earn-NVDA-2026-12-21',
  date: '2026-12-21',
  type: 'earnings',
  ticker: 'NVDA',
  title: 'Nvidia results',
  importance: 'high',
  description: 'Quarterly results.',
  source: { name: 'Nasdaq', url: 'https://www.nasdaq.com/market-activity/earnings', readAt: '2026-12-17T22:10:00Z', fetchedBy: 'events_worker' },
  user_id: 'u-123',
  followers: 4,
  inWatchlist: true,
  heldBy: ['u-123'],
} as unknown as CalendarEvent;
const macro: CalendarEvent = { id: 'rba-minutes-2026-12-22', date: '2026-12-22', type: 'macro', ticker: null, title: 'RBA Board Minutes', importance: 'medium' };

beforeEach(() => {
  state.allowed = true;
  state.read = { events: [stored, macro], source: 'live', updatedAt: '2026-12-17T22:10:00Z' };
  state.reads = 0;
  state.limitedOn = [];
});

describe('GET /api/calendar/public', () => {
  it('serves the public fields of each event and nothing else', async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body.updatedAt).toBe('2026-12-17T22:10:00Z');
    expect(Object.keys(body.events[0]).sort()).toEqual(['date', 'description', 'id', 'importance', 'source', 'ticker', 'title', 'type']);
    expect(Object.keys(body.events[0].source).sort()).toEqual(['name', 'readAt', 'url']);
    expect(body.events[1]).toEqual({ ...macro, description: null });
    const text = JSON.stringify(body);
    for (const field of ['user_id', 'followers', 'inWatchlist', 'heldBy', 'fetchedBy', 'u-123']) expect(text).not.toContain(field);
  });

  it('is cacheable when it answers, and never cached when it does not', async () => {
    expect((await GET(request())).headers.get('Cache-Control')).toBe('public, s-maxage=600, stale-while-revalidate=1800');
    state.read = { events: [], source: 'live', updatedAt: null, unavailable: true };
    expect((await GET(request())).headers.get('Cache-Control')).toBe('no-store');
  });

  it('is rate limited per caller, and a limited caller gets no read at all', async () => {
    state.allowed = false;
    const response = await GET(request());
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('42');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({ ok: false, reason: 'rate_limited' });
    expect(state.reads).toBe(0);
    expect(state.limitedOn).toEqual(['ip:203.0.113.9']);
  });

  it('says a failed read failed, and never stands the sample set in for it', async () => {
    state.read = { events: [], source: 'live', updatedAt: null, unavailable: true };
    const response = await GET(request());
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('a deploy with no database serves nothing, so Solo never asks itself', async () => {
    state.read = null;
    const response = await GET(request());
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ ok: false, reason: 'not_served' });
  });

  it('an empty calendar is an empty list, not a failure', async () => {
    state.read = { events: [], source: 'live', updatedAt: null };
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, updatedAt: null, events: [] });
  });
});
