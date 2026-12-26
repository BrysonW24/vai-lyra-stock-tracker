import { exchangeOf, isTradingDayOn } from '@/lib/market-calendar';
import { shiftDay } from '@/lib/market-story/load';
import { sessionDayWords } from '@/lib/local-day';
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
 * What the changes are measured from. A daily score's change is against its own exchange's trading day before: "Since
 * Thursday" when that is one day for every row, "Since US Wednesday, ASX Thursday" when it is one for each exchange,
 * and no day at all when one exchange's scores are from different days. Any other score: "Since the last scan". The same two intervals lib/updates/signal-change-words.ts says.
 */
export function changesSince(signals: ReadonlyArray<Pick<SignalRow, 'symbol' | 'scoredOn' | 'scoredDay' | 'sample'>>, now?: Date): string {
  const rows = signals.filter((signal) => !signal.sample);
  const from = new Map<'US' | 'ASX', Set<string>>();
  for (const signal of rows) {
    const day = signal.scoredOn === 'daily' ? (signal.scoredDay ?? '').slice(0, 10) : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return 'Since the last scan';
    const exchange = exchangeOf(signal.symbol);
    let before = shiftDay(day, -1);
    while (!isTradingDayOn(before, exchange)) before = shiftDay(before, -1);
    from.set(exchange, (from.get(exchange) ?? new Set()).add(before));
  }
  const days = new Set([...from.values()].flatMap((each) => [...each]));
  const [one] = days;
  if (!one) return 'Since the last scan';
  if (days.size === 1) return `Since ${sessionDayWords(one, now)}`;
  if ([...from.values()].some((each) => each.size > 1)) return 'Since the trading day before';
  const each = [...from].map(([exchange, [day]]) => ({ exchange, day: day! })).sort((a, b) => a.day.localeCompare(b.day));
  return `Since ${each.map(({ exchange, day }) => `${exchange} ${sessionDayWords(day, now)}`).join(', ')}`;
}
