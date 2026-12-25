/** The sign-out address typed or followed as a link: a real page, and nobody is signed out. */
import { NextRequest } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';

const cookies = vi.hoisted(() => vi.fn());
vi.mock('next/headers', () => ({ cookies }));

import { middleware } from '@/middleware';
import { GET } from '../route';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('leads to Account and leaves the saved sign-in alone', () => {
  const service = vi.fn();
  vi.stubGlobal('fetch', service);
  const response = GET(new Request('https://app.test/auth/signout', { headers: { cookie: 'sb-x-auth-token=saved' } }));
  expect(response.status).toBe(307);
  expect(response.headers.get('location')).toBe('https://app.test/account');
  expect(response.headers.get('set-cookie')).toBeNull();
  expect(cookies).not.toHaveBeenCalled();
  expect(service).not.toHaveBeenCalled();
});

it('takes a visitor on to the welcome page', async () => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key');
  const next = GET(new Request('https://app.test/auth/signout')).headers.get('location')!;
  const landed = await middleware(new NextRequest(next));
  expect(new URL(landed.headers.get('location')!).pathname).toBe('/welcome');
});
