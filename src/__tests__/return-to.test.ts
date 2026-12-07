/**
 * A Telegram link to a screen must end on that screen, even when the tap arrives signed out, and
 * the remembered path must never send anyone off this site.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({ user: null as unknown }));
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: hoisted.user } }) } }),
}));

import { internalDestination, RETURN_COOKIE } from '@/lib/auth/return-to';
import { middleware } from '../middleware';

const onboarded = { user_metadata: { onboarded: true } };

function req(path: string, cookies: Record<string, string> = {}, accept = 'text/html'): NextRequest {
  const r = new NextRequest(`https://app.test${path}`, { headers: { accept } });
  for (const [k, v] of Object.entries(cookies)) r.cookies.set(k, v);
  return r;
}

describe('the destination survives the gate and sign-in', () => {
  const orig = { ...process.env };
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://x.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    hoisted.user = null;
  });
  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = orig.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = orig.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  });

  it('remembers the screen, query included, when a signed-out reader is sent to /welcome', async () => {
    const res = await middleware(req('/tickers/NVDA?nid=1&ch=telegram'));
    expect(res.headers.get('location')).toBe('https://app.test/welcome');
    expect(res.cookies.get(RETURN_COOKIE)?.value).toBe('/tickers/NVDA?nid=1&ch=telegram');
  });

  it('turns the first visit home after sign-in into that screen, once', async () => {
    hoisted.user = onboarded;
    const res = await middleware(req('/', { [RETURN_COOKIE]: '/tickers/NVDA' }, '*/*'));
    expect(res.headers.get('location')).toBe('https://app.test/tickers/NVDA');
    expect(res.cookies.get(RETURN_COOKIE)?.value).toBe('');
  });

  it('keeps it while setup is unfinished', async () => {
    hoisted.user = { user_metadata: {} };
    const res = await middleware(req('/onboarding', { [RETURN_COOKIE]: '/portfolio' }));
    expect(res.status).toBe(200);
    expect(res.cookies.get(RETURN_COOKIE)).toBeUndefined();
  });

  it('drops it when the reader goes somewhere else', async () => {
    hoisted.user = onboarded;
    const res = await middleware(req('/radar', { [RETURN_COOKIE]: '/portfolio' }));
    expect(res.status).toBe(200);
    expect(res.cookies.get(RETURN_COOKIE)?.value).toBe('');
  });

  it('ignores background fetches, which are not the reader asking for a page', async () => {
    const res = await middleware(req('/radar', {}, '*/*'));
    expect(res.cookies.get(RETURN_COOKIE)).toBeUndefined();
  });

  it('works on Solo, where the gate is the first-run cookie', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    const first = await middleware(req('/watchlist'));
    expect(first.cookies.get(RETURN_COOKIE)?.value).toBe('/watchlist');
    const after = await middleware(req('/', { lyra_explore: '1', [RETURN_COOKIE]: '/watchlist' }));
    expect(after.headers.get('location')).toBe('https://app.test/watchlist');
  });

  it.each(['https://evil.test/x', '//evil.test', '/\\evil.test', '/\t/evil.test', 'evil.test', '@evil.test'])(
    'never accepts an outside destination: %j',
    async (value) => {
      expect(internalDestination(value, 'https://app.test/')).toBeNull();
      hoisted.user = onboarded;
      const res = await middleware(req('/', { [RETURN_COOKIE]: value }));
      expect(res.status).toBe(200);
    },
  );
});
