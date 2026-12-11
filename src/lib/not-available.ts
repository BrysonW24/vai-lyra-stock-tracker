/**
 * Board row 516 (C6): a figure that was not measured is "not available", never zero, and a real zero is "0".
 * `known` turns a missing reading into NaN, which every formatter in `format.ts` prints as "-", so a null can never
 * read as "0.0" or "0%". `||` and `?? 0` on a reading are the two ways that mix-up creeps in.
 */
export function known(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : Number.NaN;
}

/** The reading when there is one (zero included), else the neutral stand-in a scoring formula needs. */
export function measuredOr(value: number | null | undefined, stand: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : stand;
}
