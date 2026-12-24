'use client';

import { createBrowserClient } from '@supabase/ssr';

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

/**
 * Browser Supabase client (anon/publishable key). Respects RLS - used for logged-in
 * user reads/writes from client components. Returns null when Supabase isn't configured
 * so the app degrades cleanly to demo mode.
 */
export function createSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createBrowserClient(url, key, { global: { fetch: fetchKeepingSignIn } });
}

export const isSupabaseConfigured = () =>
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
