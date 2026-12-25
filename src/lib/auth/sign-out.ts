/**
 * Pressing Sign out clears the saved sign-in on this device first, then tells the sign-in service.
 *
 * The service's answer is never waited for. Only a press comes here: a sign-in check with no answer does not.
 */
import { createServerClient } from '@supabase/ssr';
import { removeAiKey } from '@/lib/account';
import { closeForOwner, isClosing } from '@/lib/device-owner';
import { forgetDraft } from '@/lib/feedback/draft';
import { SIGNED_OUT, SIGNED_OUT_SECONDS, readSavedSignIn, renamed, savedSignIn, sessionOf } from '@/lib/auth/saved-sign-in';
import { stopAlertsHere } from '@/lib/push/client';
import { stopAlertsTo } from '@/lib/push/stop';

type Saved = { name: string; value: string };

/** How long the service gets to hear about it. */
export const TELL_MS = 5_000;
/** How much of that stopping the alerts gets. It needs the sign-in, so it goes first, and it must not cost the sign-out. */
const ALERTS_MS = 2_000;

/**
 * Asks the service to end a sign-in already cleared here. It works on a copy, under a name of its own, so a renewal on
 * the way cannot put the sign-in back. The service may not hear, so nothing on a page may say it did. Never throws.
 * `alerts` is the address this browser had for alerts, so the account stops sending there.
 */
export async function tellService(saved: Saved[], alerts?: Promise<string | null>): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || saved.length === 0) return;
  const copy = saved.map(({ name, value }) => ({ name: renamed(name, 'signing-out'), value }));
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
    const quiet = (async () => {
      const endpoint = await alerts;
      const { data } = endpoint ? await client.auth.getSession() : { data: { session: null } };
      if (endpoint && data.session) await stopAlertsTo(client, data.session.user.id, endpoint);
    })().catch(() => undefined);
    await Promise.race([quiet, new Promise((resolve) => setTimeout(resolve, ALERTS_MS))]);
    await client.auth.signOut();
  })().catch(() => undefined);
  await Promise.race([told, limit]);
  clearTimeout(timer);
}

const loadAgain = (event: Event): void => {
  event.stopImmediatePropagation();
  window.location.reload();
};

/** What a form, a switch or a list can save on. */
const PRESSES = ['click', 'submit', 'change', 'keydown'] as const;

/**
 * The old screen stays up until the welcome page has loaded. A press on it saves nothing, here or in any form: it opens
 * the welcome page. Heard before the screen itself hears it, and only until that page is open.
 */
const opensWelcome = (event: Event): void => {
  if (!isClosing()) {
    for (const press of PRESSES) window.removeEventListener(press, opensWelcome, { capture: true });
    return;
  }
  if (event instanceof KeyboardEvent && event.key !== 'Enter') return;
  event.preventDefault();
  event.stopImmediatePropagation();
  window.location.assign('/welcome');
};

/** For the Sign out buttons. The device is clear when this returns; the service is told behind it. */
export function signOutOfThisDevice(auth: { signOut: (options: { scope: 'local' }) => Promise<unknown> }): void {
  const saved = savedSignIn(
    document.cookie.split('; ').map((part) => {
      const cut = part.indexOf('=');
      return { name: part.slice(0, cut), value: part.slice(cut + 1) };
    }),
  );
  // The key goes while this page can still tell whose it is.
  removeAiKey();
  forgetDraft();
  const alerts = stopAlertsHere();
  const session = sessionOf(readSavedSignIn(saved, process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''));
  if (session) document.cookie = `${SIGNED_OUT}=${session}; Path=/; Max-Age=${SIGNED_OUT_SECONDS}; SameSite=Lax`;
  for (const { name } of saved) document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
  // With nothing saved this asks the service nothing. It tells the rest of the app, and other open tabs.
  void (async () => auth.signOut({ scope: 'local' }))().catch(() => undefined);
  void tellService(saved, alerts);
  closeForOwner();
  // The router keeps the pages already opened in this tab. Back loads the address again instead of showing one.
  window.addEventListener('popstate', loadAgain, { capture: true });
  for (const press of PRESSES) window.addEventListener(press, opensWelcome, { capture: true });
}
