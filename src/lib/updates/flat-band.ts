/**
 * One rule for sorting a session move into up, down or flat, shared with the written read.
 *
 * The writer's figures (workers/stock_scanner/daily_read.py) call a move smaller than
 * FLAT_BAND_PCT "flat". Solo's own read used a strict sign instead, so on 9 December 2026 the two
 * sites counted the same session differently: PTC closed 196.85 against 196.90 (-0.03%), flat on
 * one site and "lower" on the other. The number lives here for the app; a test reads the Python
 * file and fails if the two differ, so they cannot drift apart again.
 */

/** A move smaller than this, in percent, is flat: not up, not down. Same value as the worker's FLAT_BAND_PCT. */
export const FLAT_BAND_PCT = 0.05;

export type MoveSide = 'up' | 'down' | 'flat';

/** Which side of the band a move (in percent) falls on. The edges belong to up and down, as in the worker. */
export function moveSide(pct: number): MoveSide {
  if (pct >= FLAT_BAND_PCT) return 'up';
  if (pct <= -FLAT_BAND_PCT) return 'down';
  return 'flat';
}

/**
 * A move in percent, signed, to one decimal place: "+2.1%", "-0.4%". A move that rounds to zero
 * carries no sign ("0.0%"), so nothing ever prints as "-0.0%".
 */
export function formatMove(pct: number): string {
  const size = Math.abs(pct).toFixed(1);
  if (size === '0.0') return '0.0%';
  return `${pct > 0 ? '+' : '-'}${size}%`;
}

/** A move in words for a single name: "flat" inside the band, the signed figure outside it. */
export function describeMove(pct: number): string {
  return moveSide(pct) === 'flat' ? 'flat' : formatMove(pct);
}
