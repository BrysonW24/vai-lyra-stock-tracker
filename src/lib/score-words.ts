import scoreLabel from '../../contracts/notifications/score-label.json';
import type { ScoreBreakdown, SignalStatus } from '@/types/scanner';
import { dayLabel } from '@/lib/local-day';

/**
 * One set of words for a score that may not exist, shared by every screen, update and AI grounding.
 * A missing score is never 0, a first scan is never "+0" or "flat", and only a real 0 change is "no change".
 */
export const NO_SCORE_YET = 'no score yet';
export const FIRST_SCAN = 'first scan';
export const NO_CHANGE = 'no change';

/** An engine status as one word on a screen. */
export const STATUS_WORD: Record<SignalStatus, string> = {
  strong_setup: 'Strong',
  watchlist_setup: 'Forming',
  weakening: 'Weakening',
  overextended: 'Overextended',
  invalidated: 'Invalidated',
  no_signal: 'No setup',
};

/** True for a score (or a change) the engine actually stored. */
export function isKnown(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** The close a score counts to, from its own row: "At the Fri 11 Dec close". Undefined when the row kept no day. */
export function scoredAtWords(day: string | null | undefined): string | undefined {
  return day && /^\d{4}-\d\d-\d\d$/.test(day) ? `At the ${dayLabel(day)} close` : undefined;
}

/** "72", or "no score yet". */
export function scoreText(score: number | null | undefined): string {
  return isKnown(score) ? String(Math.round(score)) : NO_SCORE_YET;
}

/**
 * The change since the last scan: "+3", "-2", "no change", "first scan" (nothing to compare with), or
 * "no score yet" when the row has no score at all. Pass the score so a scoreless row never reads "first scan".
 */
export function changeText(delta: number | null | undefined, score?: number | null): string {
  if (score !== undefined && !isKnown(score)) return NO_SCORE_YET;
  if (!isKnown(delta)) return FIRST_SCAN;
  const whole = Math.round(delta);
  if (whole === 0) return NO_CHANGE;
  return whole > 0 ? `+${whole}` : `-${Math.abs(whole)}`;
}

/** "score 72 +3", "score 72, no change", "score 72, first scan", or "no score yet": one phrase for lists and grounding. */
export function scorePhrase(score: number | null | undefined, delta: number | null | undefined): string {
  if (!isKnown(score)) return NO_SCORE_YET;
  const change = changeText(delta, score);
  return change === FIRST_SCAN || change === NO_CHANGE ? `score ${scoreText(score)}, ${change}` : `score ${scoreText(score)} ${change}`;
}

/** Sort by score, highest first; a row with no score goes last. */
export function byScoreDesc<T extends { score: number | null }>(a: T, b: T): number {
  return knownDesc(a.score, b.score);
}

/** Sort by change, biggest rise first; a first scan (or no score) goes last, never in the middle as a 0. */
export function byChangeDesc<T extends { scoreDelta: number | null }>(a: T, b: T): number {
  return knownDesc(a.scoreDelta, b.scoreDelta);
}

/** Compare two figures, highest first; a missing one (null) goes last. */
export function knownDesc(a: number | null, b: number | null): number {
  const knownA = isKnown(a);
  const knownB = isKnown(b);
  if (knownA && knownB) return b - a;
  if (knownA) return -1;
  if (knownB) return 1;
  return 0;
}

/** The parts the engine stored, with missing ones left out (never handed on as a 0). */
export function knownParts(breakdown: ScoreBreakdown): Partial<Record<keyof ScoreBreakdown, number>> {
  const out: Partial<Record<keyof ScoreBreakdown, number>> = {};
  for (const [key, value] of Object.entries(breakdown) as [keyof ScoreBreakdown, number | null][]) {
    if (isKnown(value)) out[key] = value;
  }
  return out;
}

/** Scores by symbol, with scoreless rows left out: for maps that read a missing name as "not scored". */
export function knownScores<T extends { symbol: string; score: number | null }>(rows: T[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of rows) if (isKnown(row.score)) out[row.symbol] = row.score;
  return out;
}

/**
 * Said wherever the score alone would otherwise read as a reason to act. True while the market test on Track Record
 * has no verdict; whoever changes that verdict's words changes this with them.
 */
export const SCORE_UNTESTED = 'The score is not yet shown to beat the average scanned stock.';

/**
 * The one line beside a score or a strong setup, in every message: a reading list, not yet shown to beat the average
 * stock. The words are one contract, shared with the workers' messages (workers/stock_scanner/score_label.py). A
 * message cannot read the market test's result, so the line is always said; the nightly run says so as an error
 * the night the test passes (scripts/track-record-measured.mjs), and the line is taken out of the contract that day.
 */
export const STRONG_LIST_UNTESTED: string = scoreLabel.untested;

/**
 * Said once in every Telegram message that prints a score from the hourly scan (the founder, 26 Dec 2026). The app
 * works the same share's score out from daily prices, so the page a message opens can show another figure.
 */
export const SCORE_FROM_HOURLY: string = scoreLabel.hourly;
