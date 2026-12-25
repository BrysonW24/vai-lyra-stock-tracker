/** Every page asks "is this name retired?" about each scanned name. The list behind it is read once, not once a name. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCacheForTests } from '@/lib/cache';
import { isRetired } from '@/lib/retired-symbols';
import { resetHoldsForTests } from '@/lib/server-hold';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: vi.fn(() => null) }));

const NAMES = Array.from({ length: 99 }, (_, i) => `NAME${i}`);
const store = { asked: 0, holds: null as string[] | null, away: false };
const database = { asked: 0, off: ['GONE'], fails: false };

const withDatabase = () => {
  const query = {
    select: () => query,
    eq: () => query,
    limit: async () => {
      database.asked += 1;
      return database.fails ? { data: null, error: { message: 'down' } } : { data: database.off.map((symbol) => ({ symbol })), error: null };
    },
  };
  vi.mocked(createSupabaseAdminClient).mockReturnValue({ from: () => query } as never);
};
/** As a page asks: eight at a time. */
const askAll = async () => {
  for (let i = 0; i < NAMES.length; i += 8) await Promise.all(NAMES.slice(i, i + 8).map(isRetired));
};

beforeEach(() => {
  Object.assign(store, { asked: 0, holds: ['GONE'], away: false });
  Object.assign(database, { asked: 0, off: ['GONE'], fails: false });
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://store.test');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'made-up');
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    store.asked += 1;
    if (store.away) return new Response('no', { status: 503 });
    const [command, , value] = JSON.parse(String(init.body)) as string[];
    if (command === 'SET') store.holds = JSON.parse(value) as string[];
    return Response.json({ result: command === 'GET' ? (store.holds && JSON.stringify(store.holds)) : 'OK' });
  });
  vi.useFakeTimers();
  withDatabase();
  resetCacheForTests();
  resetHoldsForTests();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetCacheForTests();
  resetHoldsForTests();
});

describe('the retired list', () => {
  it('is read from the store once for a whole page of names', async () => {
    await askAll();
    expect(await isRetired('gone')).toBe(true);
    expect(store.asked).toBe(1);
    expect(database.asked).toBe(0);
  });

  it('is read from the database once when the store does not answer', async () => {
    store.away = true;
    await askAll();
    expect(await isRetired('GONE')).toBe(true);
    expect(database.asked).toBe(1);
  });

  it('is read again after a minute, so a name switched off is not missed', async () => {
    expect(await isRetired('LATER')).toBe(false);
    store.holds = ['GONE', 'LATER'];
    vi.advanceTimersByTime(59_000);
    expect(await isRetired('LATER')).toBe(false);
    vi.advanceTimersByTime(1_000);
    expect(await isRetired('LATER')).toBe(true);
  });

  it('is asked for again at once after a read that failed', async () => {
    store.holds = null;
    database.fails = true;
    expect(await isRetired('GONE')).toBe(false);
    database.fails = false;
    expect(await isRetired('GONE')).toBe(true);
  });

  it('is never asked for where there is no database', async () => {
    vi.mocked(createSupabaseAdminClient).mockReturnValue(null as never);
    await askAll();
    expect(await isRetired('ANSS')).toBe(true);
    expect(store.asked).toBe(0);
  });
});
