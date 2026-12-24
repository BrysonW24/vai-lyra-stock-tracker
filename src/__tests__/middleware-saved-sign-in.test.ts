/** The real sign-in library with a sign-in due for renewal: only a clear refusal may empty the saved one. */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { middleware } from '../middleware';

const NAME = 'sb-x-auth-token';
const due = `base64-${Buffer.from(JSON.stringify({ access_token: 'a.b.c', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 1, user: { id: 'u1' } })).toString('base64url')}`;
const open = (path: string) => {
  const request = new NextRequest(`https://app.test${path}`);
  request.cookies.set(NAME, due);
  return middleware(request);
};
const service = (status: number, code: string) =>
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ code, message: 'no' }, { status, headers: { 'x-supabase-api-version': '2024-01-01' } })));

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a saved sign-in when the service says too many requests', () => {
  it.each([['/portfolio', 503], ['/welcome', 200], ['/api/holdings', 200]])('is left as it was on %s', async (path, status) => {
    service(429, 'over_request_rate_limit');
    const res = await open(path);
    expect(fetch).toHaveBeenCalled();
    expect(res.status).toBe(status);
    expect(res.headers.getSetCookie()).toEqual([]);
    // Nor is the page or route behind told there is no sign-in.
    expect(res.headers.get('x-middleware-request-cookie')).toBeNull();
  });
});

it('a sign-in the service refuses is still emptied, as before', async () => {
  service(400, 'refresh_token_not_found');
  const res = await open('/welcome');
  expect(res.cookies.get(NAME)?.value).toBe('');
  expect((await open('/portfolio')).headers.get('location')).toBe('https://app.test/welcome');
});
