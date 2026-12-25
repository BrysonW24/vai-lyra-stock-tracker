import { STRONG_SCORE, WATCH_SCORE } from '@/lib/score-bands';

/**
 * How many alerts, in place of a score to set (v3 review, around the core, 4). More is the score the app calls
 * worth watching, Fewer the score it calls strong. Nothing here changes what an account has saved: a number that
 * is neither is shown as the reader's own, and is changed only when they pick one and press Save. A new account
 * is set up on the strong score, so most readers open this on Fewer.
 */
export const MORE_FLOOR = WATCH_SCORE;
export const FEWER_FLOOR = STRONG_SCORE;

export type HowMany = 'more' | 'fewer' | 'own';

export function howMany(floor: number): HowMany {
  return floor === MORE_FLOOR ? 'more' : floor === FEWER_FLOOR ? 'fewer' : 'own';
}

export const HOW_MANY_NAME: Record<HowMany, string> = { more: 'More', fewer: 'Fewer', own: 'Your own' };

/**
 * What each choice sends. The score is not only for setups: a price move is scored by its size, so a higher
 * floor drops the smaller moves too.
 */
export function howManySends(choice: HowMany, ownFloor: number): string {
  if (choice === 'more') return `Setups scoring ${MORE_FLOOR} or more, and smaller price moves too`;
  if (choice === 'fewer') return `Strong setups, ${FEWER_FLOOR} or more, and bigger price moves`;
  return `Alerts scoring ${ownFloor} or more, as it is set now`;
}

/** The floor a choice saves. Your own saves the number already saved, so picking it changes nothing. */
export function floorFor(choice: HowMany, ownFloor: number): number {
  return choice === 'more' ? MORE_FLOOR : choice === 'fewer' ? FEWER_FLOOR : ownFloor;
}

/** True of every choice: these are scored at the top, so no floor drops them. */
export const ALWAYS_COME = 'Price levels you set and risk alerts come either way.';
