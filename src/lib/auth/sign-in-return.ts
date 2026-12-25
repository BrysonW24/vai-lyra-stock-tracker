import { safeInternalPath } from '@/lib/auth/safe-redirect';

/**
 * The page a Sign in button was pressed on, so signing in goes back to it. The site gate keeps its own note for a page
 * it turned away (return-to.ts); this is for a button on a page that was already open.
 *
 * Kept in this tab only and never in the address, because a page's own address can name a share.
 */
const KEY = 'lyra.signInReturn';
/** As long as the gate's own note lasts. */
const KEPT_MS = 30 * 60_000;
export const SIGN_IN = '/auth/login';

/** Doors in, not places to come back to. */
const DOORS = /^\/(auth|welcome|onboarding)(\/|$)/;

/** Call as the button is pressed. */
export function keepSignInReturn(at: Pick<Location, 'pathname' | 'search' | 'hash'> = window.location): void {
  if (DOORS.test(at.pathname)) return;
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ to: `${at.pathname}${at.search}${at.hash}`, at: Date.now() }));
  } catch {
    /* Nowhere to keep it: signing in goes to Home, as it did before. */
  }
}

/** Where to go once signed in: that page, once, or Home. */
export function takeSignInReturn(): string {
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null') as { to?: unknown; at?: unknown } | null;
    window.sessionStorage.removeItem(KEY);
    if (typeof kept?.to !== 'string' || typeof kept.at !== 'number' || Date.now() - kept.at > KEPT_MS) return '/';
    // The address reader drops tabs and line breaks, which can turn a path into another site, so the origin is checked too.
    const path = safeInternalPath(kept.to);
    return new URL(path, window.location.origin).origin === window.location.origin ? path : '/';
  } catch {
    return '/';
  }
}
