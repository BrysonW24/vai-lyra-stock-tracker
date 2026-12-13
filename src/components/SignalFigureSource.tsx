import type { SignalRow } from '@/types/scanner';
import { FigureSource } from '@/components/FigureSource';
import { isStoredRead } from '@/lib/bar-basis';
import { STORED_HOURLY_SIGNAL_SOURCES, type SignalFigureId } from '@/lib/figures/sources';

const LABELS: Record<SignalFigureId, string> = {
  A10: 'volume ratio',
  A11: '60-period low distance',
  A12: 'moving averages',
  A25: 'score change',
};

/** One source/read-time rule for the registered signal figures on ticker and radar. */
export function SignalFigureSource({ id, signal, solo }: { id: SignalFigureId; signal: SignalRow; solo: boolean }) {
  // A legacy Solo demo row without a daily recomputation is authored data, not a market read.
  const sample = signal.sample === true || (solo && signal.scoredOn !== 'daily');
  return (
    <FigureSource
      id={id}
      label={LABELS[id]}
      asOf={!sample && signal.scoredOn === 'daily' ? signal.lastUpdated : null}
      sample={sample}
      sourceText={isStoredRead(signal, solo) ? STORED_HOURLY_SIGNAL_SOURCES[id] : undefined}
      fixed
    />
  );
}
