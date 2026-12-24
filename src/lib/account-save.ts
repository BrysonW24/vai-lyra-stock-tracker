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
 *
 * `onTour: 'device'` is for a save the caller can keep on this device, such as a holding. A tour has no
 * session, so the account could only answer "sign in" after the holding was typed or its file checked.
 * Nothing is sent there either: the holding stays on this device, where setup keeps a tour's answers
 * and where creating an account picks them up.
 */
export function accountSave(url: string, init: RequestInit, onTour?: 'device'): Promise<Response> {
  if (isSupabaseConfigured() && !(onTour === 'device' && onDemoTour())) return fetch(url, init);
  return Promise.resolve(new Response(JSON.stringify({ ok: false, demo: true }), { headers: { 'Content-Type': 'application/json' } }));
}
