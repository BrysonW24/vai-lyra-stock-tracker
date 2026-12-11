/**
 * Row 595 (walk V9-S018): on Solo, the home card's "Set up my console" goes to /onboarding?resume=1.
 * A device can carry the onboarded cookie from one answered question while its setup is not done,
 * so the middleware lets that request through instead of bouncing it home. Plain /onboarding still
 * sends a set-up device home.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { middleware } from '../middleware';

const req = (path: string, cookies: Record<string, string> = {}) => {
  const r = new NextRequest(`https://app.test${path}`);
  for (const [k, v] of Object.entries(cookies)) r.cookies.set(k, v);
  return r;
};

describe('Solo /onboarding with the onboarded cookie (row 595)', () => {
  const orig = { ...process.env };
  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  });
  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = orig.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = orig.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  });

  it('lets "Set up my console" (?resume=1) through to the questions', async () => {
    const res = await middleware(req('/onboarding?resume=1', { lyra_onboarded: '1' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('location')).toBeNull();
  });

  it('still sends plain /onboarding home for a set-up device', async () => {
    const res = await middleware(req('/onboarding', { lyra_onboarded: '1' }));
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://app.test/');
  });
});
