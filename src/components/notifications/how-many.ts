import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/lib/notifications/types';
import { STRONG_SCORE } from '@/lib/score-bands';

/**
 * How many alerts, in place of a score to set (v3 review, around the core, 4). More is the floor every account
 * starts on, so a reader who never chose hears exactly what they heard before; Fewer is strong setups only. A
 * number saved as neither is the reader's own: it is shown as saved and is changed only when they pick one.
 */
export const MORE_FLOOR = DEFAULT_NOTIFICATION_PREFERENCES.minRelevanceScore;
export const FEWER_FLOOR = STRONG_SCORE;

export type HowMany = 'more' | 'fewer' | 'own';

export function howMany(floor: number): HowMany {
  return floor === MORE_FLOOR ? 'more' : floor === FEWER_FLOOR ? 'fewer' : 'own';
}

export const HOW_MANY_NAME: Record<HowMany, string> = { more: 'More', fewer: 'Fewer', own: 'Your own' };

/** What each choice sends, in the score's own terms. */
export function howManySends(choice: HowMany, ownFloor: number): string {
  if (choice === 'more') return `Setups scoring ${MORE_FLOOR} or more`;
  if (choice === 'fewer') return `Strong setups only, ${FEWER_FLOOR} or more`;
  return `Setups scoring ${ownFloor} or more, as you saved it`;
}

/** The floor a choice saves. Your own saves the number already saved, so picking it changes nothing. */
export function floorFor(choice: HowMany, ownFloor: number): number {
  return choice === 'more' ? MORE_FLOOR : choice === 'fewer' ? FEWER_FLOOR : ownFloor;
}
