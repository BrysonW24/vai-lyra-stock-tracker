import { isTradingDay, shiftDay } from '@/lib/market-story/load';
import { byScoreDesc, isKnown } from '@/lib/score-words';
import type { SignalRow } from '@/types/scanner';

/** A name that crossed the strong line at the last read: above it now ("New"), or below it now ("Left"). */
export interface SetupChange {
  symbol: string;
  score: number;
  kind: 'New' | 'Left';
}

type Row = Pick<SignalRow, 'symbol' | 'score' | 'scoreDelta' | 'sample'>;

/**
 * The names whose score crossed the engine's strong line since the read before, new ones first, highest
 * score first in each. A first scan has no earlier score, so it crosses nothing. A sample row is left out
 * unless the whole screen is the marked demo.
 */
export function setupChanges(signals: readonly Row[], strongLine: number, samples = false): SetupChange[] {
  const rows = signals.flatMap((signal): SetupChange[] => {
    if ((signal.sample && !samples) || !isKnown(signal.score) || !isKnown(signal.scoreDelta)) return [];
    const now = signal.score >= strongLine;
    const before = signal.score - signal.scoreDelta >= strongLine;
    return now === before ? [] : [{ symbol: signal.symbol, score: signal.score, kind: now ? 'New' : 'Left' }];
  });
  const of = (kind: SetupChange['kind']) => rows.filter((row) => row.kind === kind).sort(byScoreDesc);
  return [...of('New'), ...of('Left')];
}

/**
 * What the changes are measured from: "Since Thursday" when every row is a daily score (its change is against
 * the trading day before), else "Since the last scan". The same two intervals lib/updates/signal-change-words.ts says.
 */
export function changesSince(signals: ReadonlyArray<Pick<SignalRow, 'scoredOn' | 'scoredDay' | 'sample'>>): string {
  const rows = signals.filter((signal) => !signal.sample);
  const newest = rows.map((signal) => (signal.scoredOn === 'daily' ? (signal.scoredDay ?? '').slice(0, 10) : '')).sort();
  const last = newest.at(-1);
  if (!last || newest[0] === '' || !/^\d{4}-\d{2}-\d{2}$/.test(last)) return 'Since the last scan';
  let before = shiftDay(last, -1);
  while (!isTradingDay(before)) before = shiftDay(before, -1);
  return `Since ${new Date(`${before}T12:00:00Z`).toLocaleDateString('en-AU', { weekday: 'long', timeZone: 'UTC' })}`;
}
