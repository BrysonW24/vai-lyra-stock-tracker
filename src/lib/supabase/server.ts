import { createServerClient } from '@supabase/ssr';
import { createClient, type UserResponse } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { cache } from 'react';

/**
 * Catch the silent split where the worker fills the DB (unprefixed SUPABASE_URL set) but the
 * app serves demo because the browser-readable NEXT_PUBLIC_SUPABASE_URL is missing. The browser
 * client can ONLY read NEXT_PUBLIC_* - so this must be set in the deploy env regardless. We warn
 * once at module load rather than fail silently.
 */
if (process.env.SUPABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_URL) {
  console.warn(
    '[supabase] SUPABASE_URL is set but NEXT_PUBLIC_SUPABASE_URL is NOT - the browser will run in DEMO mode. ' +
      'Set NEXT_PUBLIC_SUPABASE_URL (+ NEXT_PUBLIC_SUPABASE_ANON_KEY) in the deploy env to serve live data.',
  );
}

/** One of these for each page being built. Outside a page build, such as in an API route, a new one every time. */
const pageBuild = cache((): { reader?: Promise<UserResponse> } => ({}));

/**
 * Server Supabase client (anon key + the request's auth cookies). RLS applies, so
 * queries automatically return only the signed-in user's private rows. Returns null
 * when Supabase isn't configured (demo mode). Falls back to the unprefixed SUPABASE_URL
 * for the URL (the service client already does this) so server routes still work if only
 * the public URL var is missing; the anon key remains required.
 *
 * It never empties the saved sign-in. The sign-in library would, when a renewal is turned away for too many requests,
 * and a page or route must not sign someone out for that. A sign-in the service clearly refuses is emptied by the
 * middleware, which runs before every page and route, and signing out empties it itself (lib/auth/sign-out.ts).
 */
export async function createSupabaseServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;

  const cookieStore = await cookies();

  const client = createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        if (cookiesToSet.every(({ value }) => value === '')) return;
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component where cookies are read-only - middleware
          // refreshes the session instead, so this is safe to ignore.
        }
      },
    },
  });

  // The parts of one page each ask who is signed in. The answer is the same for all of them, so the page asks once.
  const page = pageBuild();
  if (page === pageBuild()) {
    const ask = client.auth.getUser.bind(client.auth);
    client.auth.getUser = (jwt) => (jwt ? ask(jwt) : (page.reader ??= ask()));
  }
  return client;
}

/**
 * The anon key and no sign-in, for reading public rows after a reply has gone. The client above could renew the
 * reader's sign-in then, with no reply left to carry the new one back.
 */
export function createSupabasePublicClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Convenience: the current authenticated user (or null). */
export async function getSessionUser() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}

/**
 * Server-only service client for backend-owned global writes such as adding a newly quoted ticker
 * to stock_tickers before inserting a user-owned portfolio row. Never return this to the browser.
 */
export function createSupabaseServiceClient() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
