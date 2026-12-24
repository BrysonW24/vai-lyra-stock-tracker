/** Reads the saved sign-in from its cookies, in the browser or the middleware. It checks nothing: that is the service's job. */
type Cookie = { name: string; value: string };
export type SavedSignIn = { access_token?: unknown; user?: { id?: unknown; email?: unknown } };

/** As @supabase/ssr names its cookies: whole, in numbered parts, and the code kept while signing in. */
const SAVED = /^sb-.+-auth-token/;
export const savedSignIn = <T extends { name: string }>(cookies: T[]): T[] => cookies.filter(({ name }) => SAVED.test(name));
/** The sign-in alone, whole or in parts, without the code kept for one still under way. */
export const signInOnly = <T extends { name: string }>(cookies: T[]): T[] => cookies.filter(({ name }) => /^sb-.+-auth-token(\.\d+)?$/.test(name));
/** The same cookie under a name of our own, for a copy. */
export const renamed = (name: string, to: string): string => name.replace(SAVED, to);

const decoded = (part: string): string =>
  new TextDecoder().decode(Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

/** What is saved for this site's service. Null: nothing is. 'unknown': something is, and nobody can read it. */
export function readSavedSignIn(cookies: Cookie[], address: string): SavedSignIn | null | 'unknown' {
  if (!URL.canParse(address)) return null;
  const name = `sb-${new URL(address).hostname.split('.')[0]}-auth-token`;
  const jar = new Map(cookies.map((cookie) => [cookie.name, cookie.value]));
  let value = jar.get(name) ?? '';
  for (let part = 0; !jar.get(name) && jar.get(`${name}.${part}`); part += 1) value += jar.get(`${name}.${part}`);
  if (!value) return null;
  try {
    const text = decodeURIComponent(value);
    const saved = JSON.parse(text.startsWith('base64-') ? decoded(text.slice(7)) : text) as SavedSignIn | null;
    return saved && typeof saved === 'object' ? saved : 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Names the last sign-in ended with Sign out in this browser, by its session. A renewal keeps its session and a new
 * sign-in has a new one, so one that was on its way when Sign out was pressed can be told apart, however late it lands.
 */
export const SIGNED_OUT = 'lyra_signed_out';
/** As long as a browser keeps a cookie: a late answer may be the last thing before the browser is closed. */
export const SIGNED_OUT_SECONDS = 400 * 24 * 60 * 60;

/** The session a saved sign-in belongs to, or null when it names none. */
export function sessionOf(saved: SavedSignIn | null | 'unknown'): string | null {
  if (!saved || saved === 'unknown' || typeof saved.access_token !== 'string') return null;
  try {
    const { session_id } = JSON.parse(decoded(saved.access_token.split('.')[1] ?? '')) as { session_id?: unknown };
    return typeof session_id === 'string' && /^[\w-]{1,64}$/.test(session_id) ? session_id : null;
  } catch {
    return null;
  }
}

/** True when what is saved is the sign-in this browser already signed out of. */
export function wasSignedOut(cookies: Cookie[], address: string): boolean {
  const mark = cookies.find(({ name }) => name === SIGNED_OUT)?.value;
  return Boolean(mark) && sessionOf(readSavedSignIn(cookies, address)) === mark;
}
