/**
 * "Which names are strong setups?" answered once. The engine's own status decides, and every surface
 * that lists or counts them (Updates, the chat's grounding) reads it here, so they can never disagree
 * the way a stricter "prime" filter and the plain status did (board row 560).
 */
export const STRONG_STATUS = 'strong_setup';

export const isStrongSetup = (status: string | null | undefined): boolean => status === STRONG_STATUS;

/** Every row whose engine status is strong_setup, in the order given. */
export function strongSetups<T>(rows: readonly T[], statusOf: (row: T) => string | null | undefined): T[] {
  return rows.filter((row) => isStrongSetup(statusOf(row)));
}
