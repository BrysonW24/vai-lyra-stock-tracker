import type { SignalRow, SignalStatus } from '@/types/scanner';
import { isKnown } from '@/lib/score-words';

/**
 * One wire row about a score change, in words that cannot contradict themselves (row 432, V4-056).
 *
 * The wire used to print "score rising - now no signal (+42)": "rising" beside a status that says
 * there is nothing to see, and no word on what the change was measured against. A row now says
 * where the score went, over which interval, and where that leaves the name - "score rose to 55
 * since the previous trading day - not yet a setup". The wire adds the signed change after it.
 */

/** Where the new score leaves the name, in plain words. Depends on the direction for the two in-between states. */
function where(status: SignalStatus, rising: boolean): string {
  switch (status) {
    case 'strong_setup':
      return 'a strong setup';
    case 'watchlist_setup':
      return rising ? 'now a watchlist setup' : 'still a watchlist setup';
    case 'weakening':
      return 'weakening';
    case 'invalidated':
      return 'the setup has broken down';
    case 'overextended':
      return 'stretched after a run';
    case 'no_signal':
    default:
      return rising ? 'not yet a setup' : 'no setup';
  }
}

/** The interval the change covers: a daily recompute against the trading day before, a stored row against the scan before. */
export function changeInterval(signal: Pick<SignalRow, 'scoredOn'>): string {
  return signal.scoredOn === 'daily' ? 'since the previous trading day' : 'since the last scan';
}

/**
 * The words for one score change, or null when the row should not be on the wire at all: a sample
 * row (not a read), no change, or a change that would put the earlier score outside 0 to 100.
 */
export function signalChangeLabel(signal: Pick<SignalRow, 'score' | 'scoreDelta' | 'status' | 'scoredOn' | 'sample'>): string | null {
  // A sample row, a first scan, or a row with no score has no change to tell.
  if (signal.sample || !isKnown(signal.scoreDelta) || !isKnown(signal.score)) return null;
  const delta = Math.round(signal.scoreDelta);
  if (delta === 0) return null;
  const now = Math.round(signal.score);
  const before = now - delta;
  if (!Number.isFinite(now) || before < 0 || before > 100) return null;
  const rising = delta > 0;
  return `score ${rising ? 'rose' : 'fell'} to ${now} ${changeInterval(signal)} - ${where(signal.status, rising)}`;
}
