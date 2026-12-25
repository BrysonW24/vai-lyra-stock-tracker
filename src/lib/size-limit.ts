/**
 * How much of a book one name may be before Lyra says so: the reader's own maximum position size where they
 * set one, else 20%. Home, the trade check, the trade plan and Ask's sizing all read it here, so no two
 * screens can hold the same holding to different limits.
 */
export const ONE_NAME_PCT = 20;

export interface OneNameLimit {
  pct: number;
  /** The reader chose it. False: Lyra's 20%, because they set none or it could not be read. */
  own: boolean;
}

export function oneNameLimit(saved?: unknown): OneNameLimit {
  return typeof saved === 'number' && Number.isFinite(saved) && saved > 0 ? { pct: saved, own: true } : { pct: ONE_NAME_PCT, own: false };
}
