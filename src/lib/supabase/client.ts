'use client';

import { createBrowserClient, parseCookieHeader, serializeCookieHeader, type CookieMethodsBrowser } from '@supabase/ssr';
import { signInOnly, wasSignedOut } from '@/lib/auth/saved-sign-in';

/**
 * A renewal turned away for too many requests is passed on as "busy" (503). The sign-in library then keeps the saved
 * sign-in and tries again, as it does when the service is down. Told 429, it empties the sign-in of a tab woken late.
 * Signing in and a renewal the service clearly refuses are passed on as they came. The Sign out buttons do not rely on
 * any answer: they clear this device first (lib/auth/sign-out.ts).
 */
const fetchKeepingSignIn: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  const address = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return res.status === 429 && address.includes('/auth/v1/token?grant_type=refresh_token') ? new Response(null, { status: 503 }) : res;
};

/** What this browser has saved, without a sign-in it already signed out of: the middleware drops the same one. */
function savedHere(): { name: string; value: string }[] {
  if (typeof document === 'undefined') return [];
  const cookies = parseCookieHeader(document.cookie).map(({ name, value }) => ({ name, value: value ?? '' }));
  if (!wasSignedOut(cookies, process.env.NEXT_PUBLIC_SUPABASE_URL ?? '')) return cookies;
  const ended = signInOnly(cookies);
  for (const { name } of ended) document.cookie = serializeCookieHeader(name, '', { path: '/', maxAge: 0 });
  return cookies.filter((cookie) => !ended.includes(cookie));
}

const cookiesHere: CookieMethodsBrowser = {
  getAll: savedHere,
  setAll(toSet) {
    if (typeof document === 'undefined') return;
    for (const { name, value, options } of toSet) document.cookie = serializeCookieHeader(name, value, options);
    savedHere();
  },
};

/**
 * Browser Supabase client (anon/publishable key). Respects RLS - used for logged-in
 * user reads/writes from client components. Returns null when Supabase isn't configured
 * so the app degrades cleanly to demo mode.
 */
export function createSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createBrowserClient(url, key, { cookies: cookiesHere, global: { fetch: fetchKeepingSignIn } });
}

export const isSupabaseConfigured = () =>
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
