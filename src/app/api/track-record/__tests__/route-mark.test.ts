/**
 * `?mark=1`: the market test's verdict alone, for the label beside every score. Home, a stock's page and the
 * watchlist all ask it, so it must never read signal_outcomes or start a measurement: an old kept record made the
 * full read measure every row again, and that much reading from every page load would use up the month's allowance.
 */
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({ client: null as unknown, publicClient: null as unknown, scopes: [] as string[], allowed: true }));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => hoisted.client,
  createSupabasePublicClient: () => hoisted.publicClient,
}));

const afterwards = vi.hoisted(() => ({ work: [] as Promise<unknown>[] }));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (work: () => Promise<unknown>) => void afterwards.work.push(work()),
}));

vi.mock('@/lib/ratelimit', () => ({
  rateLimitShared: async (_who: string, { scope }: { scope: string }) => {
    hoisted.scopes.push(scope);
    return { allowed: hoisted.allowed, remaining: 100, retryAfterSec: 7 };
  },
}));

import { resetCacheForTests } from '@/lib/cache';
import { GET } from '../route';

const whole = () => GET(new NextRequest('http://localhost/api/track-record'));
const mark = () => GET(new NextRequest('http://localhost/api/track-record?mark=1'));

/** Strong setups with a 20-day result, as Production returns them. */
const outcomes = (count: number) => Array.from({ length: count }, (_, i) => ({
  symbol: `S${i}`, signal_type: 'oversold_recovery', signal_status: 'strong_setup', signal_score: 80,
  return_1d: 1, return_5d: 2, return_20d: 3, return_60d: null, signal_candle_time: `2026-11-${String((i % 28) + 1).padStart(2, '0')}T15:30:00Z`,
}));

function clientWithRows(rows: unknown[]) {
  const chain = {
    select: () => chain,
    order: () => chain,
    range: (from: number, to: number) => Promise.resolve({ data: rows.slice(from, to + 1), error: null }),
  };
  return { from: vi.fn(() => chain) };
}

afterEach(() => {
  hoisted.client = null;
  hoisted.publicClient = null;
  hoisted.scopes = [];
  hoisted.allowed = true;
  afterwards.work = [];
  vi.useRealTimers();
  resetCacheForTests();
});

describe('GET /api/track-record?mark=1', () => {
  it('says null and reads no table when nothing is kept', async () => {
    const client = clientWithRows(outcomes(3));
    hoisted.client = client;
    hoisted.publicClient = client;
    const reply = await mark();
    expect(await reply.json()).toEqual({ ok: true, mark: null });
    expect(client.from).not.toHaveBeenCalled();
    expect(afterwards.work).toEqual([]);
  });

  it('gives the kept verdict, and nothing else of the record', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-23T22:00:00Z'), toFake: ['Date'] });
    hoisted.client = clientWithRows(outcomes(3));
    const kept = (await (await whole()).json()) as { scoreTest: { passMark: string } };
    const reply = (await (await mark()).json()) as Record<string, unknown>;
    expect(reply).toEqual({ ok: true, mark: kept.scoreTest.passMark });
    expect(['passed', 'not_passed', 'too_early']).toContain(reply.mark);
  });

  it('never measures again, however old the kept record is', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-23T22:00:00Z'), toFake: ['Date'] });
    hoisted.client = clientWithRows(outcomes(3));
    await whole();
    const later = clientWithRows(outcomes(5));
    hoisted.client = later;
    hoisted.publicClient = later;
    vi.setSystemTime(new Date('2026-12-30T22:00:00Z'));
    for (let i = 0; i < 5; i += 1) expect((await mark()).status).toBe(200);
    await Promise.all(afterwards.work);
    expect(later.from).not.toHaveBeenCalled();
    expect(afterwards.work).toEqual([]);
  });

  it('answers with no database at all', async () => {
    expect(await (await mark()).json()).toEqual({ ok: true, mark: null });
  });

  it('has an allowance of its own, apart from the whole record', async () => {
    await mark();
    expect(hoisted.scopes).toEqual(['track-record-mark']);
    hoisted.scopes = [];
    await whole();
    expect(hoisted.scopes).toEqual(['track-record']);
  });

  it('says so when its allowance is used up', async () => {
    hoisted.allowed = false;
    const reply = await mark();
    expect(reply.status).toBe(429);
    expect(reply.headers.get('Retry-After')).toBe('7');
  });
});
