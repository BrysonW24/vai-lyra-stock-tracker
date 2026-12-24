/**
 * Pressing Sign out clears the saved sign-in on this device first, then tells the sign-in service.
 *
 * The service's answer is never waited for. Only a press comes here: a sign-in check with no answer does not.
 */
import { createServerClient } from '@supabase/ssr';

type Saved = { name: string; value: string };

/** As @supabase/ssr names its cookies: whole, in numbered parts, and the code kept while signing in. */
const SAVED = /^sb-.+-auth-token/;
export const savedSignIn = <T extends { name: string }>(cookies: T[]): T[] => cookies.filter(({ name }) => SAVED.test(name));

/** How long the service gets to hear about it. */
export const TELL_MS = 5_000;

/**
 * Asks the service to end a sign-in already cleared here. It works on a copy, under a name of its own, so a renewal on
 * the way cannot put the sign-in back. The service may not hear, so nothing on a page may say it did. Never throws.
 */
export async function tellService(saved: Saved[]): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || saved.length === 0) return;
  const copy = saved.map(({ name, value }) => ({ name: name.replace(SAVED, 'signing-out'), value }));
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      stop.abort();
      resolve();
    }, TELL_MS);
  });
  const told = (async () => {
    const client = createServerClient(url, key, {
      cookieOptions: { name: 'signing-out' },
      cookies: { getAll: () => copy, setAll: () => {} },
      global: { fetch: (input, init) => fetch(input, { ...init, signal: stop.signal }) },
    });
    await client.auth.signOut();
  })().catch(() => undefined);
  await Promise.race([told, limit]);
  clearTimeout(timer);
}

/** For the Sign out buttons. The device is clear when this returns; the service is told behind it. */
export function signOutOfThisDevice(auth: { signOut: (options: { scope: 'local' }) => Promise<unknown> }): void {
  const saved = savedSignIn(
    document.cookie.split('; ').map((part) => {
      const cut = part.indexOf('=');
      return { name: part.slice(0, cut), value: part.slice(cut + 1) };
    }),
  );
  for (const { name } of saved) document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
  // With nothing saved this asks the service nothing. It tells the rest of the app, and other open tabs.
  void (async () => auth.signOut({ scope: 'local' }))().catch(() => undefined);
  void tellService(saved);
}
