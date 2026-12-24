/** The feedback box asks which tickers are the reader's own, so it can take them out of a public post. */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb, type FakeDb } from '@/lib/changes/__tests__/fake-db';
import { resetRateLimits } from '@/lib/ratelimit';

let db: FakeDb | null;
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => db?.client ?? null }));

import { GET } from '../route';

async function ask(ip = '10.0.0.1') {
  const res = await GET(new NextRequest('https://lyra.test/api/feedback/own', { headers: { 'x-forwarded-for': ip } }));
  return { status: res.status, cache: res.headers.get('cache-control'), body: (await res.json()) as { ok: boolean; own?: string[] } };
}

beforeEach(() => {
  resetRateLimits();
  for (const name of ['UPSTASH_REDIS_REST_URL', 'KV_REST_API_URL']) vi.stubEnv(name, '');
  db = fakeDb('u1', {
    portfolio_positions: [
      { user_id: 'u1', symbol: 'NVDA', is_active: true },
      { user_id: 'u1', symbol: 'CBA.AX', is_active: true },
      { user_id: 'u1', symbol: 'SOLD', is_active: false },
      { user_id: 'u2', symbol: 'THEIRS', is_active: true },
    ],
    watchlist_items: [
      { user_id: 'u1', symbol: 'TSLA', is_active: true },
      { user_id: 'u1', symbol: 'NVDA', is_active: true },
      { user_id: 'u1', symbol: 'DROPPED', is_active: false },
      { user_id: 'u2', symbol: 'ALSOTHEIRS', is_active: true },
    ],
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the tickers a reader holds or watches', () => {
  it('are their own, the ones they have now, each once, and for their browser only', async () => {
    expect(await ask()).toEqual({ status: 200, cache: 'private, no-store', body: { ok: true, own: ['NVDA', 'CBA.AX', 'TSLA'] } });
  });

  it('are not known when the sign-in could not be read, and never an empty list', async () => {
    db = null;
    expect(await ask()).toEqual({ status: 401, cache: 'private, no-store', body: { ok: false } });
  });

  it('are none for a reader with nothing held or watched', async () => {
    db = fakeDb('u3');
    expect((await ask()).body).toEqual({ ok: true, own: [] });
  });

  it.each(['portfolio_positions', 'watchlist_items'])('say so when %s could not be read, so the box can tell the reader', async (table) => {
    db!.missing.add(table);
    expect(await ask()).toEqual({ status: 500, cache: 'private, no-store', body: { ok: false } });
  });

  it('answer one address thirty times a minute and then ask it to wait', async () => {
    for (let n = 0; n < 30; n += 1) expect((await ask('10.9.9.9')).status).toBe(200);
    expect(await ask('10.9.9.9')).toMatchObject({ status: 429, body: { ok: false } });
    expect((await ask('10.9.9.8')).status).toBe(200);
  });
});
