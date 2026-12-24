/** A sign-in that could not be checked is not a visitor: no app page is served, and the same address says so. */
import { AuthApiError, AuthRetryableFetchError, AuthSessionMissingError } from '@supabase/supabase-js';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Cookies = { setAll: (cookies: Array<{ name: string; value: string; options: object }>) => void };
const auth = vi.hoisted(() => ({ getUser: null as unknown as (cookies: Cookies) => Promise<{ data: { user: unknown }; error: unknown }> }));
vi.mock('@supabase/ssr', () => ({
  createServerClient: (_url: string, _key: string, options: { cookies: Cookies }) => ({ auth: { getUser: () => auth.getUser(options.cookies) } }),
}));

import { middleware } from '../middleware';

const fails = (error: unknown) => async () => ({ data: { user: null }, error });
const LOST = new AuthRetryableFetchError('Failed to fetch', 0);
const open = (path: string, cookies: Record<string, string> = {}) => {
  const request = new NextRequest(`https://app.test${path}`);
  for (const [name, value] of Object.entries(cookies)) request.cookies.set(name, value);
  return middleware(request);
};

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key');
  auth.getUser = fails(LOST);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('an app page when the sign-in could not be checked', () => {
  it.each([
    ['the connection is lost', LOST],
    ['the service is down', new AuthRetryableFetchError('Service unavailable', 503)],
    ['there were too many requests', new AuthApiError('slow down', 429, 'over_request_rate_limit')],
  ])('says so at the same address when %s', async (_what, error) => {
    auth.getUser = fails(error);
    const res = await open('/portfolio');
    expect(res.status).toBe(503);
    expect(res.headers.get('location')).toBeNull();
    expect(res.headers.get('cache-control')).toContain('no-store');
    const page = await res.text();
    expect(page).toContain('Lyra could not check your sign-in.');
    // An empty address is the page it is on, so it goes back to what was asked for. No script, so it never does so by itself.
    expect(page).toContain('<a href="">Try again</a>');
    expect(page).not.toMatch(/<script|http-equiv/i);
  });

  it.each(['/', '/portfolio', '/tickers/NVDA', '/watchlist', '/account', '/settings', '/onboarding'])('never opens %s, whichever way the check fails', async (path) => {
    const ways = [fails(LOST), fails(new AuthApiError('slow down', 429, 'over_request_rate_limit')), async () => { throw new Error('unreachable'); }];
    for (const way of ways) {
      auth.getUser = way;
      const res = await open(path, { 'sb-x-auth-token': 'mine' });
      expect(res.status).toBe(503);
      // This header is how the middleware lets a page through.
      expect(res.headers.get('x-middleware-next')).toBeNull();
    }
  });

  it('comes in five seconds when the check never answers', async () => {
    vi.useFakeTimers();
    auth.getUser = () => new Promise(() => {});
    const said = vi.fn();
    void open('/portfolio', { 'sb-x-auth-token': 'mine' }).then((res) => said(res.status));
    await vi.advanceTimersByTimeAsync(4_900);
    expect(said).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(said).toHaveBeenCalledWith(503);
  });

  it('shows nothing of the address or the reason', async () => {
    const page = await (await open('/tickers/NVDA?note=mine', { 'sb-x-auth-token': 'secret' })).text();
    expect(page).not.toMatch(/NVDA|mine|secret|fetch|supabase/i);
  });

  it('passes on a sign-in that was renewed on the way', async () => {
    auth.getUser = async (cookies) => {
      cookies.setAll([{ name: 'sb-x-auth-token', value: 'renewed', options: { path: '/' } }]);
      return { data: { user: null }, error: LOST };
    };
    const res = await open('/portfolio', { 'sb-x-auth-token': 'spent' });
    expect(res.status).toBe(503);
    expect(res.cookies.get('sb-x-auth-token')?.value).toBe('renewed');
  });

  it('does not open the tour to someone with a saved sign-in', async () => {
    expect((await open('/portfolio', { lyra_demo: '1', 'sb-x-auth-token.0': 'part' })).status).toBe(503);
    expect((await open('/portfolio', { lyra_demo: '1' })).status).toBe(200);
  });
});

describe('what still works while the check is failing', () => {
  it.each(['/welcome', '/auth/login', '/auth/callback?code=1', '/auth/signout', '/api/health', '/support'])('%s is let through', async (path) => {
    expect((await open(path)).status).toBe(200);
  });
});

describe('a clear answer that nobody is signed in', () => {
  it.each([
    ['no session', new AuthSessionMissingError()],
    ['a session the service refuses', new AuthApiError('bad jwt', 403, 'bad_jwt')],
  ])('goes to the welcome page: %s', async (_what, error) => {
    auth.getUser = fails(error);
    const res = await open('/portfolio');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://app.test/welcome');
  });
});
