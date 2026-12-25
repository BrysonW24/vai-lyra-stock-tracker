/**
 * Middleware fail-safe contract. On 2026-07-17 a total production outage happened because
 * `supabase.auth.getUser()` in the middleware threw (auth blip / edge fetch failure) with no
 * error handling - crashing the middleware on EVERY request, so every page and API returned
 * MIDDLEWARE_INVOCATION_FAILED at once. These pin the fix: a middleware must NEVER hard-crash the
 * whole app. When auth is unavailable it fails SAFE - public/API pass through, an app page says the
 * sign-in could not be checked (503, at the same address) - and it never crashes.
 */
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

type GetUser = () => Promise<{ data: { user: unknown } }>;
const hoisted = vi.hoisted(() => ({ getUser: (async () => ({ data: { user: null } })) as GetUser }));

vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({ auth: { getUser: hoisted.getUser } }),
}));

import { middleware } from '../middleware';

const ENV = { url: 'https://x.supabase.co', key: 'anon-key' };

function req(path: string, cookies: Record<string, string> = {}): NextRequest {
  const r = new NextRequest(`https://app.test${path}`);
  for (const [k, v] of Object.entries(cookies)) r.cookies.set(k, v);
  return r;
}

describe('middleware fail-safe (never 500 the whole app)', () => {
  const orig = { ...process.env };
  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = orig.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = orig.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    hoisted.getUser = async () => ({ data: { user: null } });
  });

  it('when getUser THROWS, an app page says the sign-in could not be checked instead of crashing', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = ENV.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ENV.key;
    hoisted.getUser = async () => {
      throw new Error('auth service unreachable from the edge');
    };
    const res = await middleware(req('/portfolio'));
    expect(res.status).toBe(503); // a page of ours, not a crash
    expect(res.headers.get('location')).toBeNull();
    expect(await res.text()).toContain('Lyra could not check your sign-in.');
  });

  it('when getUser THROWS, an /api route passes through (it enforces its own auth)', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = ENV.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ENV.key;
    hoisted.getUser = async () => {
      throw new Error('boom');
    };
    const res = await middleware(req('/api/health'));
    expect(res.status).toBe(200); // NextResponse.next() - passthrough
  });

  it('when getUser THROWS, a public page passes through', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = ENV.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ENV.key;
    hoisted.getUser = async () => {
      throw new Error('boom');
    };
    const res = await middleware(req('/welcome'));
    expect(res.status).toBe(200);
  });

  it('a signed-in user on an app page is let through (happy path still works)', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = ENV.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ENV.key;
    hoisted.getUser = async () => ({ data: { user: { user_metadata: { onboarded: true } } } });
    const res = await middleware(req('/portfolio'));
    expect(res.status).toBe(200);
  });

  it('the demo-tour cookie survives an auth outage (read-only tour)', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = ENV.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ENV.key;
    hoisted.getUser = async () => {
      throw new Error('boom');
    };
    const res = await middleware(req('/portfolio', { lyra_demo: '1' }));
    expect(res.status).toBe(200);
  });

  it.each(['/manifest.webmanifest', '/sw.js'])(
    'lets the PWA asset %s through before Solo onboarding',
    async (path) => {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      const res = await middleware(req(path));
      expect(res.status).toBe(200);
      expect(res.headers.get('location')).toBeNull();
    },
  );

  // Board row 494: the whole questionnaire starts from blanks, so an account that has finished
  // setup is not walked through it again from a plain link.
  it('sends a signed-in account that has finished setup home from plain /onboarding', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = ENV.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ENV.key;
    hoisted.getUser = async () => ({ data: { user: { user_metadata: { onboarded: true } } } });
    const res = await middleware(req('/onboarding'));
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://app.test/');
  });

  it.each(['/onboarding?beat=profile', '/onboarding?replay=1'])('still opens %s for that account', async (path) => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = ENV.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ENV.key;
    hoisted.getUser = async () => ({ data: { user: { user_metadata: { onboarded: true } } } });
    expect((await middleware(req(path))).status).toBe(200);
  });

  it('still opens /onboarding for a signed-in account that has not finished setup', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = ENV.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ENV.key;
    hoisted.getUser = async () => ({ data: { user: { user_metadata: {} } } });
    expect((await middleware(req('/onboarding'))).status).toBe(200);
  });

  // Someone who changes their mind part way through setup must be able to delete their account.
  describe('the page an account is deleted on, before setup is finished', () => {
    const open = (path: string, user: unknown, cookies: Record<string, string> = {}) => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = ENV.url;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ENV.key;
      hoisted.getUser = async () => ({ data: { user } });
      return middleware(req(path, cookies));
    };
    const unfinished = { user_metadata: {} };

    it('opens for the signed-in owner, and leaves the page remembered for after setup alone', async () => {
      const res = await open('/account/data', unfinished, { lyra_next: '/portfolio' });
      expect(res.status).toBe(200);
      expect(res.headers.get('location')).toBeNull();
      expect(res.cookies.get('lyra_next')).toBeUndefined();
    });

    it.each(['/', '/account', '/account/data/handling', '/account/database', '/account/profile', '/portfolio'])('%s still goes to setup', async (path) => {
      const res = await open(path, unfinished);
      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toBe('https://app.test/onboarding');
    });

    it('stays closed to someone who is not signed in', async () => {
      const res = await open('/account/data', null);
      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toBe('https://app.test/welcome');
    });

    it('is not served when the sign-in cannot be checked', async () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = ENV.url;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ENV.key;
      hoisted.getUser = async () => {
        throw new Error('boom');
      };
      expect((await middleware(req('/account/data'))).status).toBe(503);
    });
  });

  it('keeps a returning Solo user out of onboarding unless replay was explicit', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const res = await middleware(
      req('/onboarding', { lyra_onboarded: '1' }),
    );
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://app.test/');
  });

  it('allows an explicit Solo onboarding replay for review', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const res = await middleware(
      req('/onboarding?replay=1', { lyra_onboarded: '1' }),
    );
    expect(res.status).toBe(200);
  });

  // Demo -> account handoff: /api/demo sets lyra_demo for 7 days and nothing else clears it. A
  // freshly-signed-up user still carrying it would look like a demo tour to the client, so
  // onboarding would skip cloud saves and never mark the account onboarded (infinite loop). The
  // middleware must shed the cookie the moment the request is authenticated.
  it('clears the demo cookie for an AUTHENTICATED user (fixes the never-saves loop)', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = ENV.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ENV.key;
    hoisted.getUser = async () => ({ data: { user: { user_metadata: { onboarded: true } } } });
    const res = await middleware(req('/portfolio', { lyra_demo: '1' }));
    expect(res.status).toBe(200);
    expect(res.cookies.get('lyra_demo')?.value).toBe(''); // deleted (max-age 0)
  });

  it('clears the demo cookie on the /onboarding page a not-yet-onboarded new user lands on', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = ENV.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ENV.key;
    hoisted.getUser = async () => ({ data: { user: { user_metadata: {} } } }); // not onboarded
    const res = await middleware(req('/onboarding', { lyra_demo: '1' }));
    expect(res.status).toBe(200); // /onboarding is where they belong, so it is served (not redirected)
    expect(res.cookies.get('lyra_demo')?.value).toBe('');
  });

  it('does NOT touch the demo cookie for an UNAUTHENTICATED tour visitor (read-only tour intact)', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = ENV.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ENV.key;
    hoisted.getUser = async () => ({ data: { user: null } });
    const res = await middleware(req('/portfolio', { lyra_demo: '1' }));
    expect(res.status).toBe(200); // the tour is allowed through
    expect(res.cookies.get('lyra_demo')).toBeUndefined(); // untouched
  });
});
