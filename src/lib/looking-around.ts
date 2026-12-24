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
