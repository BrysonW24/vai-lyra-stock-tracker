/**
 * GET /api/updates/briefing/latest - Home's Evening briefing card reads the newest briefing already
 * stored, from the same two sources the Updates page reads. Nothing stored is "empty"; a source that
 * did not answer, with nothing in the other, is a failure and never "empty".
 */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredBriefing } from '@/lib/updates/store';

const state = vi.hoisted(() => ({
  allowed: true,
  database: true,
  paidRows: [] as Array<{ started_at: string; finished_at: string; payload: unknown }>,
  paidError: null as null | { message: string },
  storeOn: true,
  storeThrows: false,
  stored: [] as StoredBriefing[],
}));

vi.mock('@/lib/ratelimit', () => ({
  rateLimitShared: async () => (state.allowed ? { allowed: true, remaining: 29, retryAfterSec: 0 } : { allowed: false, remaining: 0, retryAfterSec: 30 }),
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => {
    if (!state.database) return null;
    const query = {
      select: () => query,
      eq: () => query,
      order: () => query,
      limit: async () => ({ data: state.paidError ? null : state.paidRows, error: state.paidError }),
    };
    return { from: () => query };
  },
}));

vi.mock('@/lib/updates/store', () => ({
  updatesAvailable: () => state.storeOn,
  loadRecentBriefings: async () => {
    if (state.storeThrows) throw new Error('store down');
    return state.stored;
  },
}));

import { storyId } from '@/lib/briefing';
import { getBriefings } from '@/lib/briefing-live';
import { GET } from '../route';

const request = () => new NextRequest('http://localhost/api/updates/briefing/latest');

function payload(date: string, headlines: string[]) {
  return {
    date,
    items: headlines.map((headline, i) => ({
      headline,
      what_happened: 'What happened.',
      why_it_matters: 'Why it matters.',
      risks: 'Risks.',
      theme: 'chips',
      ticker: i === 0 ? 'nvda' : '',
      sources: [{ label: 'Reuters', url: `https://example.com/${date}/${i}` }],
    })),
  };
}

const paid = (date: string, headlines: string[]) => ({ started_at: `${date}T09:00:00Z`, finished_at: `${date}T09:40:00Z`, payload: payload(date, headlines) });
const free = (date: string, headlines: string[]): StoredBriefing => ({ kind: 'briefing', date, publishedAt: `${date}T09:45:00.000Z`, payload: payload(date, headlines) } as StoredBriefing);

beforeEach(() => {
  Object.assign(state, { allowed: true, database: true, paidRows: [], paidError: null, storeOn: true, storeThrows: false, stored: [] });
});

describe('the latest briefing for Home', () => {
  it('is empty when neither source holds one', async () => {
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, status: 'empty' });
  });

  it('is empty, not a failure, when neither source is set up', async () => {
    Object.assign(state, { database: false, storeOn: false });
    expect(await (await GET(request())).json()).toEqual({ ok: true, status: 'empty' });
  });

  it('is a failure, never empty, when the database read fails and the store holds none', async () => {
    state.paidError = { message: 'permission denied' };
    const res = await GET(request());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, reason: 'store_unavailable' });
  });

  it('is a failure, never empty, when the store does not answer and the database holds none', async () => {
    state.storeThrows = true;
    expect((await GET(request())).status).toBe(503);
  });

  it('still shows a briefing one source holds when the other did not answer', async () => {
    state.storeThrows = true;
    state.paidRows = [paid('2026-12-17', ['Chip order'])];
    const body = await (await GET(request())).json();
    expect(body.status).toBe('stored');
    expect(body.briefing.date).toBe('2026-12-17');
  });

  it('keeps the newest date, and the paid briefing when both have the same date', async () => {
    state.paidRows = [paid('2026-12-16', ['Paid sixteenth'])];
    state.stored = [free('2026-12-17', ['Free seventeenth'])];
    expect((await (await GET(request())).json()).briefing.items[0].headline).toBe('Free seventeenth');
    state.stored = [free('2026-12-16', ['Free sixteenth'])];
    expect((await (await GET(request())).json()).briefing.items[0].headline).toBe('Paid sixteenth');
  });

  it('hands back only the first two headlines and the count, nothing about any reader, never cached shared', async () => {
    state.paidRows = [paid('2026-12-17', ['One', 'Two', 'Three', 'Four'])];
    const res = await GET(request());
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const { briefing } = await res.json();
    expect(Object.keys(briefing).sort()).toEqual(['count', 'date', 'generatedAt', 'items']);
    expect(briefing.count).toBe(4);
    expect(briefing.generatedAt).toBe('2026-12-17T09:40:00Z');
    // Each names its story by the mark /briefing works out from the same stored briefing, and the two differ.
    const [stored] = (await getBriefings(1)).briefings;
    const [one, two] = stored.items.map((item) => storyId(stored.date, item));
    expect(one).not.toBe(two);
    expect(briefing.items).toEqual([
      { story: one, headline: 'One', company: '', ticker: 'NVDA', label: expect.any(String) },
      { story: two, headline: 'Two', company: '', ticker: '', label: expect.any(String) },
    ]);
  });

  it('is rate limited', async () => {
    state.allowed = false;
    const res = await GET(request());
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('30');
  });
});

describe('getBriefings, which the briefing and Updates pages read', () => {
  it('still reads a failed source as none, and says it could not look', async () => {
    state.paidError = { message: 'down' };
    state.storeThrows = true;
    expect(await getBriefings(1)).toEqual({ briefings: [], source: 'none', failed: true });
  });
});
