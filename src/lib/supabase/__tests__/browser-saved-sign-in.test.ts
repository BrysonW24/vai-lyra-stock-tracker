// @vitest-environment jsdom
/** The real sign-in library in a tab woken after its sign-in ran out: a busy service does not sign the reader out. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

const NAME = 'sb-x-auth-token';
const saved = () => document.cookie.split('; ').find((part) => part.startsWith(`${NAME}=`))?.slice(NAME.length + 1) ?? '';
const answers = (status: number, code: string) =>
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ code, message: 'no' }, { status, headers: { 'x-supabase-api-version': '2024-01-01' } })));

/** Each test has its own sign-in: the library remembers a renewal that failed. */
let turn = 0;
let due = '';
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  turn += 1;
  due = `base64-${Buffer.from(JSON.stringify({ access_token: 'a.b.c', refresh_token: `r${turn}`, token_type: 'bearer', expires_in: 3600, expires_at: 1, user: { id: 'u1' } })).toString('base64url')}`;
  document.cookie = `${NAME}=${due}; path=/`;
});
afterEach(async () => {
  // The one client is shared by every test here, so its last tries end before the next one starts.
  await createSupabaseBrowserClient()!.auth.stopAutoRefresh();
  await vi.advanceTimersByTimeAsync(60_000);
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Long enough for the library to stop trying again. */
const settle = async <T,>(work: Promise<T>): Promise<T> => {
  await vi.advanceTimersByTimeAsync(60_000);
  return work;
};

it('keeps the saved sign-in when a renewal is told too many requests', async () => {
  answers(429, 'over_request_rate_limit');
  await settle(createSupabaseBrowserClient()!.auth.getSession());
  expect(fetch).toHaveBeenCalled();
  expect(saved()).toBe(due);
});

it('still empties a sign-in the service clearly refuses', async () => {
  answers(400, 'refresh_token_not_found');
  await settle(createSupabaseBrowserClient()!.auth.getSession());
  expect(saved()).toBe('');
});

it('still says too many requests to someone signing in', async () => {
  answers(429, 'over_request_rate_limit');
  const { error } = await settle(createSupabaseBrowserClient()!.auth.signInWithPassword({ email: 'reader@example.com', password: 'x' }));
  expect(error?.status).toBe(429);
});
