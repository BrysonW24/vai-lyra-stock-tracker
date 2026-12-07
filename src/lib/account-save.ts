import { isSupabaseConfigured } from '@/lib/supabase/client';

/**
 * A save meant for the account. Solo has no database and its routes throw the body away, so nothing
 * is sent: the caller gets the same "demo" answer and keeps its device copy.
 */
export function accountSave(url: string, init: RequestInit): Promise<Response> {
  if (isSupabaseConfigured()) return fetch(url, init);
  return Promise.resolve(new Response(JSON.stringify({ ok: false, demo: true }), { headers: { 'Content-Type': 'application/json' } }));
}
