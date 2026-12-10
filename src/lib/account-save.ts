import { isSupabaseConfigured } from '@/lib/supabase/client';

/**
 * Looking around an account build without signing in: the cookie /api/demo sets. There is no
 * session, so anything asked of the account can only be refused.
 */
export function onDemoTour(): boolean {
  return typeof document !== 'undefined' && /(?:^|;\s*)lyra_demo=1(?:;|$)/.test(document.cookie);
}

/**
 * A save meant for the account. Solo has no database and its routes throw the body away, so nothing
 * is sent: the caller gets the same "demo" answer and keeps its device copy.
 */
export function accountSave(url: string, init: RequestInit): Promise<Response> {
  if (isSupabaseConfigured()) return fetch(url, init);
  return Promise.resolve(new Response(JSON.stringify({ ok: false, demo: true }), { headers: { 'Content-Type': 'application/json' } }));
}
