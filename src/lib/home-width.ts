/**
 * Whether this device last drew Lyra at laptop width, kept so Home can start in two columns.
 *
 * Home draws one column on a phone and two stacks from 1100px, and the two hold their cards in different orders. The
 * server cannot see the screen, so it drew one column for everyone and the browser rebuilt every card into two once
 * the app started. A COOKIE, for the reason the Simple / Full choice is one (view-mode.ts): the server reads it and
 * the right layout is in the first paint.
 *
 * It holds "1" or "0" and nothing else: nothing about the person, their book or what they opened. A missing or wrong
 * one costs a single redraw, as before it existed: Home still checks the real width once the app starts.
 */
export const HOME_WIDE_COOKIE = 'lyra_wide';

/** The width from which Home has two columns: the same query its style sheet uses (`min-[1100px]`). */
export const HOME_WIDE_QUERY = '(min-width: 1100px)';

/** One year, as the view choice is kept. */
export const HOME_WIDE_MAX_AGE = 60 * 60 * 24 * 365;

/** Only the exact stored "1" is wide. Anything else, or nothing, is the one column every width can draw. */
export function parseHomeWide(raw: string | undefined | null): boolean {
  return raw === '1';
}

/** The cookie as the browser stores it. */
export function homeWideCookie(wide: boolean): string {
  return `${HOME_WIDE_COOKIE}=${wide ? '1' : '0'}; path=/; max-age=${HOME_WIDE_MAX_AGE}; SameSite=Lax`;
}
