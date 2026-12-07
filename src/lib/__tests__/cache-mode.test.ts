/**
 * The site with accounts and Solo share one Redis. A copy with no database must never be handed what
 * a copy with one wrote: Solo showed the other site's saved world board and market read.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cacheGet, cacheSet, resetCacheForTests } from '@/lib/cache';
import { loadLatestRead, saveRead, type PublishedRead } from '@/lib/updates/store';

const redis = new Map<string, string>();

const live = () => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
};
const solo = () => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
};

beforeEach(() => {
  redis.clear();
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.example');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'token');
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const [command, key, value] = JSON.parse(String(init.body)) as string[];
    if (command === 'SET') redis.set(key, value);
    return { ok: true, json: async () => ({ result: command === 'GET' ? (redis.get(key) ?? null) : 'OK' }) };
  });
  resetCacheForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetCacheForTests();
});

describe('one Redis, two sites', () => {
  it('Solo cannot read a cached entry the account site wrote', async () => {
    live();
    await cacheSet('world:v2:snapshot', { recorded: 28 }, 60);
    solo();
    expect(await cacheGet('world:v2:snapshot')).toBeNull();
    live();
    expect(await cacheGet('world:v2:snapshot')).toEqual({ recorded: 28 });
  });

  it('Solo cannot read the market read published to the account site', async () => {
    live();
    await saveRead({ session: '2026-12-04' } as PublishedRead);
    solo();
    expect(await loadLatestRead()).toBeNull();
    live();
    expect((await loadLatestRead())?.session).toBe('2026-12-04');
  });

  it('keeps the account site on the keys it already has', async () => {
    live();
    await saveRead({ session: '2026-12-04' } as PublishedRead);
    expect([...redis.keys()].sort()).toEqual(['lyra:updates:latest-read', 'lyra:updates:read:2026-12-04']);
  });
});
