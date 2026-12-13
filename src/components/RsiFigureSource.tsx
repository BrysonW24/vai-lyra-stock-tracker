import type { SignalRow } from '@/types/scanner';
import { FigureSource } from '@/components/FigureSource';
import { STORED_HOURLY_RSI_SOURCE } from '@/lib/figures/sources';
import { isStoredRead } from '@/lib/bar-basis';

/** The RSI explanation follows the bars that actually produced this row. */
export function RsiFigureSource({ signal, solo }: { signal: SignalRow; solo: boolean }) {
  // A legacy Solo demo row without a daily recomputation is authored data, not a market read.
  const sample = signal.sample === true || (solo && signal.scoredOn !== 'daily');
  return (
    <FigureSource
      id="A08"
      label="RSI"
      asOf={!sample && signal.scoredOn === 'daily' ? signal.lastUpdated : null}
      sample={sample}
      sourceText={isStoredRead(signal, solo) ? STORED_HOURLY_RSI_SOURCE : undefined}
      fixed
    />
  );
}
