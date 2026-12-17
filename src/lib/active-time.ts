/**
 * Active time - the clock behind "Time on Lyra". It credits only time a reader is plausibly reading:
 *
 *  - Hidden time never counts. When the tab hides, time up to then is credited; when it comes back,
 *    the clock starts again from that moment.
 *  - Idle time stops counting two minutes after the last input (a tap, key, scroll or touch). A reader
 *    who scrolls now and then keeps full credit; a tab left open on a desk does not.
 *  - Thirty minutes away, hidden or idle, ends the session: the next input or return starts a new one.
 *
 * Pure: every step takes an explicit `now` (ms) and returns the new state plus what to credit, so the
 * tracker owns the real clock and the tests own a fake one.
 */

/** Time after the last input that still counts as reading. */
export const IDLE_GRACE_MS = 2 * 60 * 1000;
/** Time away, hidden or idle, after which the next return starts a new session. */
export const AWAY_MS = 30 * 60 * 1000;

export interface ActiveClock {
  /** Start of the stretch not yet credited. */
  since: number;
  /** The last input, return or page change. */
  lastInput: number;
  /** When the tab hid, or null while it is visible. */
  hiddenAt: number | null;
}

export interface Step {
  clock: ActiveClock;
  /** Milliseconds to credit to the page the reader was on. */
  creditMs: number;
  /** True when this step begins a new session. */
  newSession: boolean;
}

export function startClock(now: number): ActiveClock {
  return { since: now, lastInput: now, hiddenAt: null };
}

/** What has been earned since the last credit: up to now, but never past the last input plus the grace. */
function earned(clock: ActiveClock, now: number): number {
  if (clock.hiddenAt !== null) return 0;
  const end = Math.min(now, clock.lastInput + IDLE_GRACE_MS);
  return Math.max(0, end - clock.since);
}

/** Credit what has been earned and keep going (a page change, or a flush before the page closes). */
export function take(clock: ActiveClock, now: number): Step {
  return { clock: { ...clock, since: now }, creditMs: earned(clock, now), newSession: false };
}

/**
 * A tap, key, scroll or touch. Within the grace it only moves the last input, so a stream of scroll
 * events writes nothing; after an idle gap it credits up to the grace, skips the gap, and after a long
 * idle starts a new session.
 */
export function input(clock: ActiveClock, now: number): Step {
  if (clock.hiddenAt !== null) return { clock, creditMs: 0, newSession: false };
  if (now - clock.lastInput <= IDLE_GRACE_MS) return { clock: { ...clock, lastInput: now }, creditMs: 0, newSession: false };
  const creditMs = earned(clock, now);
  const newSession = now - clock.lastInput >= AWAY_MS;
  return { clock: { since: now, lastInput: now, hiddenAt: null }, creditMs, newSession };
}

/** The tab hid: credit what was earned, then stop the clock. */
export function hide(clock: ActiveClock, now: number): Step {
  if (clock.hiddenAt !== null) return { clock, creditMs: 0, newSession: false };
  return { clock: { ...clock, since: now, hiddenAt: now }, creditMs: earned(clock, now), newSession: false };
}

/** The tab came back: the clock starts again from now, and a long absence starts a new session. */
export function show(clock: ActiveClock, now: number): Step {
  if (clock.hiddenAt === null) return { clock, creditMs: 0, newSession: false };
  const awayFrom = Math.min(clock.hiddenAt, clock.lastInput + IDLE_GRACE_MS);
  const newSession = now - awayFrom >= AWAY_MS;
  return { clock: { since: now, lastInput: now, hiddenAt: null }, creditMs: 0, newSession };
}
