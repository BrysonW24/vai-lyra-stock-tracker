import { z } from 'zod';

/**
 * How far a reader said their holdings could fall before it was more than they would sit through: whole percent, 20
 * for a fall of 20% (account_fall_limits, migration 143). Only ever their own answer. With none saved there is no
 * line to draw, and none is guessed from anything else they told Lyra.
 */
export const MIN_FALL_LIMIT_PCT = 1;
export const MAX_FALL_LIMIT_PCT = 90;

const limit = z.number().int().min(MIN_FALL_LIMIT_PCT).max(MAX_FALL_LIMIT_PCT);

/** What a screen sends to save it. Any other field is refused. */
export const FallLimitInput = z.object({ limitPct: limit }).strict();

const FallLimitRow = z.object({ limit_pct: limit });

/** A stored row as the limit, or null when it makes no sense. */
export function limitFromRow(row: unknown): number | null {
  const parsed = FallLimitRow.safeParse(row);
  return parsed.success ? parsed.data.limit_pct : null;
}
