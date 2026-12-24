/**
 * Whose values this page keeps in the browser.
 *
 * A value written while signed in is stored under its name and the account's id, so two people who share a browser
 * keep their own. With nobody signed in the plain name is used. A page belongs to whoever it was opened for: if
 * another account signs in from another tab, this page reads and writes nothing until it loads again.
 */

/** The values kept per account, by plain name. The profile is last: its email says whose the earlier values are. */
export const OWN_NAMES = [
  'lyra.account.ai',
  'lyra.account.agent',
  'lyra.onboarding.progress',
  'lyra.onboarding.summary',
  'lyra.trade.planned-reason',
  'lyra.account.profile',
] as const;
export type OwnName = (typeof OWN_NAMES)[number];

/** Which account the values still under a plain name belong to, once shown: its id, or 'several'. */
const EARLIER = 'lyra.device.earlier';

type Account = { id: string; email: string };

/** The account named by the saved sign-in. Null: nobody is signed in. 'unknown': there is a sign-in nobody can read. */
function savedAccount(): Account | null | 'unknown' {
  const address = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!address || typeof document === 'undefined') return null;
  // The name @supabase/ssr gives its cookie, whole or in numbered parts.
  const name = `sb-${new URL(address).hostname.split('.')[0]}-auth-token`;
  const jar = new Map(document.cookie.split('; ').map((part) => [part.slice(0, part.indexOf('=')), part.slice(part.indexOf('=') + 1)]));
  let value = jar.get(name) ?? '';
  for (let part = 0; !jar.get(name) && jar.get(`${name}.${part}`); part += 1) value += jar.get(`${name}.${part}`);
  if (!value) return null;
  try {
    const text = decodeURIComponent(value);
    const json = text.startsWith('base64-')
      ? new TextDecoder().decode(Uint8Array.from(atob(text.slice(7).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))
      : text;
    const user = (JSON.parse(json) as { user?: { id?: unknown; email?: unknown } }).user;
    return typeof user?.id === 'string' && user.id ? { id: user.id, email: typeof user.email === 'string' ? user.email : '' } : 'unknown';
  } catch {
    return 'unknown';
  }
}

/** Who this page was opened for: an account's id, or null for nobody. Undefined until it is first asked. */
let page: string | null | undefined;

/** The page's owner, or 'unknown' when nothing may be read or written. */
function owner(): string | null | 'unknown' {
  const saved = savedAccount();
  if (saved === 'unknown') return page ?? 'unknown';
  if (page === undefined) {
    page = saved?.id ?? null;
    if (saved) bringForward(saved);
  }
  // A sign-in that ended by itself leaves the page with the person it was opened for.
  return saved && saved.id !== page ? 'unknown' : page;
}

/** For signing in or out without a new page load: the next read asks again who is here. */
export function forgetOwner(): void {
  page = undefined;
}

/** True when another account has signed in since this page was opened. */
export const openedForAnother = (): boolean => page !== undefined && owner() === 'unknown' && savedAccount() !== 'unknown';

/** True when this page was opened for an account and nobody is signed in now. */
export const ownerHasLeft = (): boolean => typeof page === 'string' && savedAccount() === null;

/** True on a site with accounts when this page was opened by someone who is not signed in. */
export const isVisitor = (): boolean => Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) && owner() === null;

/** The name a value is stored under for whoever is here, or null when that cannot be told. */
export function ownKey(name: OwnName): string | null {
  const who = owner();
  if (who === 'unknown') return null;
  return who ? `${name}:${who}` : name;
}

export function readOwn(name: OwnName): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const key = ownKey(name);
    return key === null ? null : window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** False when it was not stored. */
export function writeOwn(name: OwnName, value: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const key = ownKey(name);
    if (key === null) return false;
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeOwn(name: OwnName): void {
  if (typeof window === 'undefined') return;
  try {
    const key = ownKey(name);
    if (key !== null) window.localStorage.removeItem(key);
  } catch {
    /* storage unavailable */
  }
}

const plain = (email: unknown): string => (typeof email === 'string' ? email.trim().toLowerCase() : '');

/**
 * Values stored before they were kept per account move to this account only when the profile beside them holds its
 * email. A plain copy goes once the new one reads back the same. Without that match they stay where they are, unused.
 */
function bringForward(account: Account): void {
  try {
    const store = window.localStorage;
    const earlier = store.getItem(EARLIER);
    if (earlier && earlier !== account.id) store.setItem(EARLIER, 'several');
    const profile = JSON.parse(store.getItem('lyra.account.profile') ?? 'null') as { email?: unknown } | null;
    if (!plain(account.email) || plain(profile?.email) !== plain(account.email)) return;
    // Kept for the values that are not per account yet: the email that shows whose they are is about to move.
    if (!earlier) store.setItem(EARLIER, account.id);
    let left = false;
    for (const name of OWN_NAMES) {
      const value = store.getItem(name);
      if (value === null) continue;
      const key = `${name}:${account.id}`;
      if (store.getItem(key) === null) {
        try {
          store.setItem(key, value);
        } catch {
          /* checked below */
        }
      }
      // The profile stays while anything else does, so the next load can still tell whose it is.
      if (store.getItem(key) === value && !(left && name === 'lyra.account.profile')) store.removeItem(name);
      else left = true;
    }
  } catch {
    /* storage unavailable, or a profile nobody can read: everything stays */
  }
}
