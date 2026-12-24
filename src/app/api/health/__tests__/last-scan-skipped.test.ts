import { describe, expect, it, vi } from 'vitest';

const calls: Array<[string, ...unknown[]]> = [];
vi.mock('@/lib/env', () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' } }));
// Nothing kept between calls: every call here reads.
vi.mock('@/lib/cache', () => ({ cacheBackendStatus: () => 'memory', cacheGet: async () => null, cacheSet: async () => true }));
vi.mock('@supabase/supabase-js', () => {
  const chain: Record<string, unknown> = {};
  for (const name of ['select', 'eq', 'neq', 'not', 'order', 'limit']) {
    chain[name] = (...args: unknown[]) => {
      calls.push([name, ...args]);
      return chain;
    };
  }
  chain.maybeSingle = async () => ({ data: { finished_at: '2026-12-10T20:00:00Z' } });
  return { createClient: () => ({ from: () => chain }) };
});

describe('/api/health last scan', () => {
  it('asks only for runs that were not skipped', async () => {
    const { GET } = await import('@/app/api/health/route');
    const body = (await (await GET()).json()) as { lastScanAt?: string | null };
    expect(calls).toContainEqual(['neq', 'status', 'skipped']);
    expect(calls).toContainEqual(['eq', 'job_name', 'hourly_stock_scanner']);
    expect(JSON.stringify(body)).toContain('2026-12-10T20:00:00Z');
  });
});
