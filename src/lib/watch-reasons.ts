import type { SignalRow } from '@/types/scanner';
import { isStoredRead } from '@/lib/bar-basis';
import { NEAR_LOW_PCT } from '@/lib/reading-words';

/**
 * Why a name is one to watch, in the words home-v3.html draws under a row. The founder, 24 Dec 2026: "I
 * really want to see the list of stocks that are ones to watch, then have the reasons why".
 *
 * Each reason is a fact the scan row already holds, put into words. Nothing is scored or decided here:
 * the engine's status still says which names are ones to watch. A reason whose fact is not true, or was
 * not read, is left out, so a row can have none. One place, so Home and the stock page say the same words.
 *
 * From Lyra's own prices only. The drawing also has a government contract and an insider purchase with
 * their amounts; those need a read by name that Home does not make yet, so they are not drawn.
 */

/** Volume this many times its usual (the 20-bar average) or more is worth saying. Under it, it is a normal day. */
export const VOLUME_REASON_FROM = 1.5;

type Facts = Pick<SignalRow, 'volumeRatio' | 'distanceFromLow' | 'priceChange1d' | 'priceVsSma50' | 'scoredOn' | 'sample'>;

const known = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);

/** "2x", "2.4x": one decimal, and no ".0". */
const times = (ratio: number) => `${String(Math.round(ratio * 10) / 10).replace(/\.0$/, '')}x`;

/**
 * The reasons for one name, strongest signal of attention first: its volume against usual, a rise off its
 * low, then where it sits against its 50-day average. `solo` is the no-account screen, whose rows are read
 * on daily bars.
 */
export function watchReasons(signal: Facts, solo = false): string[] {
  const reasons: string[] = [];
  if (known(signal.volumeRatio) && signal.volumeRatio >= VOLUME_REASON_FROM) reasons.push(`Volume ${times(signal.volumeRatio)} usual`);
  // Within the engine's own "near its low" band (reading-words.ts), and up on the day: it has come off it.
  if (known(signal.distanceFromLow) && signal.distanceFromLow >= 0 && signal.distanceFromLow <= NEAR_LOW_PCT && known(signal.priceChange1d) && signal.priceChange1d > 0) {
    reasons.push('Bounced off its low');
  }
  // A row kept from the hourly scan counts 50 hourly bars, not 50 days (bar-basis.ts), so it cannot say this.
  if (!isStoredRead(signal, solo) && known(signal.priceVsSma50) && signal.priceVsSma50 > 0) reasons.push('Above its 50-day line');
  return reasons;
}
