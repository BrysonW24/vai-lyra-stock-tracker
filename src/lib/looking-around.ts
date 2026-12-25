/**
 * Who sees "You are looking around", decided by one rule on the server and in the browser, from cookies
 * both can read. The server's answer puts the note in the first HTML, so nothing moves when it is drawn.
 *
 * 'demo'  = a visitor on the read-only tour of a deployment that has accounts.
 * 'setup' = a Solo device that chose Look around first and has not finished setup.
 */
export type LookingAround = 'demo' | 'setup' | null;

/** Not now. A cookie, so the server knows too; with no end date, it goes when the browser is closed. */
export const LOOKING_AROUND_AWAY = 'lyra_looking_around_away';

export function lookingAround(cookie: (name: string) => string | undefined, solo: boolean): LookingAround {
  const has = (name: string) => cookie(name) === '1';
  if (has(LOOKING_AROUND_AWAY)) return null;
  if (!solo) return has('lyra_demo') ? 'demo' : null;
  return has('lyra_explore') && !has('lyra_onboarded') ? 'setup' : null;
}

/**
 * What a visitor's page last showed: the sample, or what they keep on this device. A cookie, so the server's
 * first page is already the right one and nothing is swapped once it is drawn. It says which of the two and
 * nothing of what is held or watched.
 */
export type TourShown = 'sample' | 'mine';
export const TOUR_BOOK_COOKIE = 'lyra_tour_book';
export const TOUR_NAMES_COOKIE = 'lyra_tour_names';

export const tourShown = (cookie: string | undefined): TourShown => (cookie === 'mine' ? 'mine' : 'sample');

export function rememberTour(cookie: typeof TOUR_BOOK_COOKIE | typeof TOUR_NAMES_COOKIE, shown: TourShown): void {
  document.cookie = `${cookie}=${shown}; path=/; samesite=lax; max-age=31536000`;
}
