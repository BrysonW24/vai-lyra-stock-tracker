/**
 * Whose values this page keeps in the browser.
 *
 * A value written while signed in is stored under its name and the account's id, so two people who share a browser
 * keep their own. With nobody signed in the plain name is used. A page belongs to whoever it was opened for: if
 * another account signs in from another tab, this page reads and writes nothing until it loads again.
 */

import { SIGNED_OUT, readSavedSignIn, wasSignedOut } from '@/lib/auth/saved-sign-in';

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

/** Earlier values that nobody here can be shown to own. Its being there says the browser was looked at once. */
const ASIDE = 'lyra.device.set-aside';
/** Only a signed-in person has these, so one of them says an account was used here before. */
const USED = /^lyra\.(holding\.plans|trade\.reasons):./;

type Account = { id: string; email: string };

/** The mark Sign out leaves in this browser, or null when it was never pressed here. */
function signOutMark(): string | null {
  const start = `${SIGNED_OUT}=`;
  return typeof document === 'undefined' ? null : document.cookie.split('; ').find((part) => part.startsWith(start))?.slice(start.length) || null;
}

/** The account named by the saved sign-in. Null: nobody is signed in. 'unknown': there is a sign-in nobody can read. */
function savedAccount(): Account | null | 'unknown' {
  const address = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!address || typeof document === 'undefined') return null;
  const cookies = document.cookie.split('; ').map((part) => ({ name: part.slice(0, part.indexOf('=')), value: part.slice(part.indexOf('=') + 1) }));
  const saved = readSavedSignIn(cookies, address);
  // One that came back after Sign out is nobody's: the next page load drops it.
  if (saved === null || wasSignedOut(cookies, address)) return null;
  const user = saved === 'unknown' ? undefined : saved.user;
  return typeof user?.id === 'string' && user.id ? { id: user.id, email: typeof user.email === 'string' ? user.email : '' } : 'unknown';
}

/** Who this page was opened for: an account's id, or null for nobody. Undefined until it is first asked. */
let page: string | null | undefined;
/** The Sign out mark as it was when this page was opened. */
let markAtOpen: string | null = null;
/** Sign out was pressed and its screen is still up: what is typed there is nobody's to keep. */
let closing = false;

/** The page's owner, or 'unknown' when nothing may be read or written. */
function owner(): string | null | 'unknown' {
  if (closing) return 'unknown';
  const saved = savedAccount();
  if (saved === 'unknown') return page ?? 'unknown';
  if (page === undefined) {
    page = saved?.id ?? null;
    markAtOpen = signOutMark();
    if (process.env.NEXT_PUBLIC_SUPABASE_URL) sortEarlier(saved);
  }
  // A sign-in that ended by itself leaves the page with the person it was opened for. So whatever opens Look around
  // must load the page afresh, as the plain links to /api/demo do: the router alone would carry this page's owner along.
  return saved && saved.id !== page ? 'unknown' : page;
}

/** For signing in or out without a new page load: the next read asks again who is here. */
export function forgetOwner(): void {
  page = undefined;
  closing = false;
}

/** For Sign out: this page reads and saves nothing from here until the welcome page opens or someone signs in. */
export function closeForOwner(): void {
  owner();
  closing = true;
}

/** True from Sign out until the welcome page opens or someone signs in. */
export const isClosing = (): boolean => closing;

/** True when another account has signed in since this page was opened. */
export function openedForAnother(): boolean {
  const saved = savedAccount();
  return page !== undefined && saved !== null && saved !== 'unknown' && saved.id !== page;
}

/** True when this page was opened for an account and nobody is signed in now. */
export const ownerHasLeft = (): boolean => typeof page === 'string' && savedAccount() === null;

/**
 * True when Sign out was pressed in another tab after this page was opened for an account. A sign-in that ended by itself
 * leaves no mark, so its page stays up with whatever its owner was typing.
 */
export function signedOutElsewhere(): boolean {
  const mark = signOutMark();
  return ownerHasLeft() && mark !== null && mark !== markAtOpen;
}

/** True on a site with accounts when this page was opened by someone who is not signed in. */
export const isVisitor = (): boolean => Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) && owner() === null;

/** The account this page was opened for, or null for a visitor and when that cannot be told. */
export function accountHere(): string | null {
  const who = owner();
  return who === 'unknown' ? null : who;
}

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

/** The email a stored profile holds; empty when it has none or cannot be read. */
function savedEmail(profile: string | null): string {
  try {
    return plain((JSON.parse(profile ?? 'null') as { email?: unknown } | null)?.email);
  } catch {
    return '';
  }
}

type Values = Partial<Record<OwnName, string>>;
/** Where earlier values are: under their plain names, or set aside. */
type Earlier = { get: (name: OwnName) => string | null; drop: (name: OwnName) => void };

/** Sorts what was stored before each account had its own, before anything reads it. */
function sortEarlier(account: Account | null): void {
  try {
    const store = window.localStorage;
    if (account) {
      bringStart(account);
      const seen = store.getItem(EARLIER);
      if (seen && seen !== account.id) store.setItem(EARLIER, 'several');
      bringForward(account, { get: (name) => store.getItem(name), drop: (name) => store.removeItem(name) });
      const values = JSON.parse(store.getItem(ASIDE) ?? '{}') as Values;
      if (bringForward(account, { get: (name) => values[name] ?? null, drop: (name) => delete values[name] })) store.setItem(ASIDE, JSON.stringify(values));
      // An account that is not theirs has been here, and may have saved over them before their owner opens a page.
      if (!store.getItem(EARLIER)) store.setItem(EARLIER, 'several');
    }
    setAside(account !== null);
  } catch {
    /* storage unavailable, or values nobody can read: the next load tries again */
  }
}

/** True when anything here says an account was used in this browser before. */
function usedBefore(store: Storage): boolean {
  const names = Array.from({ length: store.length }, (_, i) => store.key(i) ?? '');
  return (
    names.some((name) => name === ASIDE || name === EARLIER || USED.test(name) || OWN_NAMES.some((own) => name.startsWith(`${own}:`))) ||
    signOutMark() !== null
  );
}

/**
 * A setup a visitor began goes to the first account ever used in this browser, and to no other: anywhere else it may be
 * somebody else's. The setup page still checks the account has none (onboarding-progress.ts).
 */
function bringStart(account: Account): void {
  const store = window.localStorage;
  const start = store.getItem('lyra.onboarding.progress');
  if (start === null || usedBefore(store)) return;
  try {
    if ((JSON.parse(start) as { visitor?: unknown } | null)?.visitor !== true) return;
  } catch {
    return;
  }
  const key = `lyra.onboarding.progress:${account.id}`;
  store.setItem(key, start);
  if (store.getItem(key) === start) store.removeItem('lyra.onboarding.progress');
}

/**
 * Moves earlier values to an account only when the profile beside them holds its email. Each goes from where it was
 * once the new one reads back the same. True when the email matched.
 */
function bringForward(account: Account, from: Earlier): boolean {
  const store = window.localStorage;
  if (!plain(account.email) || savedEmail(from.get('lyra.account.profile')) !== plain(account.email)) return false;
  // Kept for the values that are not per account yet: the email that shows whose they are is about to move.
  if (!store.getItem(EARLIER)) store.setItem(EARLIER, account.id);
  let left = false;
  for (const name of OWN_NAMES) {
    const value = from.get(name);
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
    if (store.getItem(key) === value && !(left && name === 'lyra.account.profile')) from.drop(name);
    else left = true;
  }
  return true;
}

/** AI settings with the key taken out, or null when they cannot be read. */
function withoutKey(value: string): string | null {
  try {
    return JSON.stringify({ ...(JSON.parse(value) as object), apiKey: '' });
  } catch {
    return null;
  }
}

/**
 * Once an account has been used in this browser, what is still under a plain name may be somebody's. It is put where
 * no page looks, one time: later a plain name is a visitor's own. An AI key is not kept, as nobody could see it there.
 */
function setAside(signedIn: boolean): void {
  const store = window.localStorage;
  if (store.getItem(ASIDE) !== null) return;
  if (!signedIn && !Array.from({ length: store.length }, (_, i) => store.key(i) ?? '').some((key) => USED.test(key))) return;
  const ai = store.getItem('lyra.account.ai');
  if (ai !== null) {
    const kept = withoutKey(ai);
    store.removeItem('lyra.account.ai');
    if (kept !== null) store.setItem('lyra.account.ai', kept);
  }
  const values: Values = {};
  for (const name of OWN_NAMES) {
    const value = store.getItem(name);
    if (value !== null) values[name] = value;
  }
  const text = JSON.stringify(values);
  store.setItem(ASIDE, text);
  if (store.getItem(ASIDE) === text) for (const name of OWN_NAMES) store.removeItem(name);
}
