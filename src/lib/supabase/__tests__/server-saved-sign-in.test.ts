/** The real sign-in library with a sign-in due for renewal: a page or route never empties the saved one, signing out does. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => jar.set(name, value),
  }),
}));

import { POST as signOut } from '@/app/auth/signout/route';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const NAME = 'sb-x-auth-token';
const DUE = `base64-${Buffer.from(JSON.stringify({ access_token: 'a.b.c', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 1, user: { id: 'u1' } })).toString('base64url')}`;
const HEADERS = { 'x-supabase-api-version': '2024-01-01' };
const answers = (answer: () => Response) => vi.stubGlobal('fetch', vi.fn(async () => answer()));
const tooMany = () => Response.json({ code: 'over_request_rate_limit', message: 'slow down' }, { status: 429, headers: HEADERS });

beforeEach(() => {
  jar.clear();
  jar.set(NAME, DUE);
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a saved sign-in read by a page or a route', () => {
  it('stays when the service says too many requests', async () => {
    answers(tooMany);
    const client = await createSupabaseServerClient();
    const { data } = await client!.auth.getUser();
    expect(data.user).toBeNull();
    expect(fetch).toHaveBeenCalled();
    expect(jar.get(NAME)).toBe(DUE);
  });

  it('is replaced by a renewed one', async () => {
    const user = { id: 'u1', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T00:00:00Z' };
    answers(() => Response.json({ access_token: 'd.e.f', refresh_token: 'r2', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user, id: 'u1' }, { headers: HEADERS }));
    const client = await createSupabaseServerClient();
    await client!.auth.getUser();
    expect(jar.get(NAME)).not.toBe(DUE);
    expect(jar.get(NAME)).toMatch(/^base64-.+/);
  });
});

it.each(['renewed', 'refused'])('keeps the first of two renewals in one request when the later answer is %s', async (late) => {
  const user = { id: 'u1' };
  let asked = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (!url.includes('/token')) return Response.json(user, { headers: HEADERS });
    const turn = ++asked;
    await new Promise((resolve) => setTimeout(resolve, turn * 20));
    if (turn === 2 && late === 'refused') return Response.json({ code: 'refresh_token_already_used', message: 'used' }, { status: 400, headers: HEADERS });
    return Response.json({ access_token: 'd.e.f', refresh_token: `renewal-${turn}`, token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user }, { headers: HEADERS });
  }));
  const clients = await Promise.all([createSupabaseServerClient(), createSupabaseServerClient()]);
  await Promise.all(clients.map((client) => client!.auth.getUser()));
  expect(asked).toBe(2);
  expect(Buffer.from(jar.get(NAME)!.slice('base64-'.length), 'base64url').toString()).toContain('renewal-1');
});

it('signing out empties it, even when the service says too many requests', async () => {
  answers(tooMany);
  const res = await signOut(new Request('https://app.test/auth/signout', { method: 'POST' }));
  expect(res.status).toBe(303);
  expect(jar.get(NAME)).toBe('');
});
