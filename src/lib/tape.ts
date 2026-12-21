/**
 * How the tapes move: Home's Markets, News and Australia, and the Insight strip.
 *
 * The founder, 21 Dec: tapes were "absolutely flying ... unreadable". Each had a fixed time for one loop,
 * so more content meant a faster tape: 120 headlines went by at 474 pixels a second. Now the speed is
 * fixed and the time follows from the width.
 */

/** How fast every tape moves, in pixels a second. The one place to change it. */
export const TAPE_SPEED = 45;

/** The space after each entry, in pixels: the renders' 16px. */
export const TAPE_GAP = 16;

/** A letter's width at the tape's 14px: measured at 6.8 in bold, set a little over so the first paint is never fast. */
const LETTER = 7.5;

/** About how wide one loop is, from its words: for the page as it arrives, before it can be measured. */
export function estimatedLoop(words: string[]): number {
  return words.reduce((width, text) => width + text.length * LETTER + TAPE_GAP, 0);
}

/** Seconds for one loop this wide. */
export function tapeSeconds(loop: number): number {
  return loop / TAPE_SPEED;
}

/** Whether everything fits its row, so the tape stands still. Wider than the row, two copies always fill it. */
export function tapeFits(loop: number, room: number): boolean {
  return loop <= room;
}

/** How many headlines the News tape carries. The rest are one tap away, on /intelligence. */
export const NEWS_ON_TAPE = 12;

/** A longer headline is left out of the tape, never cut. */
export const NEWS_LONGEST = 110;

/** The newest headlines short enough to read as they pass. */
export function newsForTape<T extends { headline: string; publishedAt: string }>(feed: T[]): T[] {
  return feed
    .filter((item) => item.headline.length <= NEWS_LONGEST)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, NEWS_ON_TAPE);
}
