import { dayLabel, localDayIso } from '@/lib/local-day';
import type { ScannerRun, ScannerRunStatus } from '@/types/scanner';

/** A company the scan read and could not score is not one it does not scan: which, why, and what a screen says. */

/**
 * The names a finished run read without scoring. A run marked failed still recorded what it read (an alert that did
 * not send marks it so), and its lists hold; a run with no version 1 record leaves them unknown.
 */
export function readUnscored(status: ScannerRunStatus, payload: Record<string, unknown> | null | undefined): NonNullable<ScannerRun['unscored']> | null {
  if (status !== 'success' && status !== 'failed') return null;
  const record = payload?.scan_coverage as { version?: unknown; price_only_symbols?: unknown } | null | undefined;
  if (record?.version !== 1) return null;
  const names = (value: unknown): string[] =>
    Array.isArray(value) ? value.flatMap((name) => (typeof name === 'string' && name.trim() ? [name.trim().toUpperCase()] : [])) : [];
  return { tooLittleData: names(record.price_only_symbols), other: [...names(payload?.symbols_not_scored), ...names(payload?.symbols_failed)] };
}

/** Why a name the last scan covered has no score, and that scan's day in Sydney (YYYY-MM-DD). */
export type NoScore = { why: 'too-little-data' | 'other'; day: string | null };

/** Undefined for a name the last scan did not list as unscored: it has a score, or the scan does not cover it. */
export function noScoreFrom(run: Pick<ScannerRun, 'unscored' | 'finishedAt'> | null | undefined, symbol: string): NoScore | undefined {
  const ticker = symbol.trim().toUpperCase();
  const why = run?.unscored?.tooLittleData.includes(ticker) ? 'too-little-data' : run?.unscored?.other.includes(ticker) ? 'other' : null;
  if (!run || !why) return undefined;
  const at = new Date(run.finishedAt);
  return { why, day: Number.isNaN(at.getTime()) ? null : localDayIso(at) };
}

/** In the place of its momentum figure, beside a label: the sentence below it carries the day. */
export function noScoreReading({ why }: NoScore): string {
  return why === 'too-little-data' ? 'Not enough data yet' : 'No score yet';
}

/** The whole of it, with the scan's day: "Lyra scanned POWL on Wed 23 Dec, but there was not enough data for a score." */
export function noScoreSentence(symbol: string, { why, day }: NoScore): string {
  const when = day ? `on ${dayLabel(day)}` : 'last time';
  return why === 'too-little-data'
    ? `Lyra scanned ${symbol} ${when}, but there was not enough data for a score.`
    : `Lyra could not score ${symbol} ${when}.`;
}
