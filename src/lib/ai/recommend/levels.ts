/**
 * The one door of the recommendation ladder: which step a reader is on. Code decides, never a model.
 * 0 facts, 1 context, 2 "take a look" cues. Calls (level 3) are not built, so `levelFor` never
 * returns 3. The one direct wording that exists, on the home screen's own-holding cards, asks
 * `directCallsAllowed`.
 *
 * Cues are off unless the server says `LYRA_CUES=on`. The truth table is
 * contracts/guardrails/levels.json.
 */
import type { ContextCard } from '@/lib/ai/context-card';
import { isFounder } from '@/lib/auth/founder';

export type Level = 0 | 1 | 2;

export interface LevelAnswer {
  level: Level;
  /** The one question that would take the reader up a step, where there is one. */
  ask: string | null;
}

export const cuesEnabled = (): boolean => process.env.LYRA_CUES === 'on';

/** Direct buy, trim or exit wording: the founder's own signed-in account only, never Solo. Server only. */
export const directCallsAllowed = (reader: { email: string | null | undefined; solo: boolean }): boolean =>
  !reader.solo && isFounder(reader.email);

/** The names a reader holds or watches. A section that could not be read adds nothing. */
export function ownNames(card: ContextCard): string[] {
  return [...new Set([...(card.holdings ?? []).map((holding) => holding.symbol), ...(card.follows.watch ?? [])])];
}

export function levelFor(card: ContextCard, cues: boolean = cuesEnabled()): LevelAnswer {
  const names = ownNames(card).length;
  // An empty subject list means "everything", which is not a choice.
  if (names === 0 && card.follows.subjects.length === 0) return { level: 0, ask: 'Which themes or names do you want to follow?' };
  if (names === 0) return { level: 1, ask: cues ? 'Which names do you hold or watch?' : null };
  return { level: cues ? 2 : 1, ask: null };
}
