import type { SignalRow } from '@/types/scanner';
import { FigureSource } from '@/components/FigureSource';
import { STORED_HOURLY_MACD_SOURCE } from '@/lib/figures/sources';
import { isStoredRead } from '@/lib/bar-basis';

/** A09 follows the bars that produced the histogram, not the page's price timestamp. */
export function MacdFigureSource({ signal, solo }: { signal: SignalRow; solo: boolean }) {
  const sample = signal.sample === true || (solo && signal.scoredOn !== 'daily');
  return (
    <FigureSource
      id="A09"
      label="the MACD histogram"
      asOf={!sample && signal.scoredOn === 'daily' ? signal.lastUpdated : null}
      sample={sample}
      sourceText={isStoredRead(signal, solo) ? STORED_HOURLY_MACD_SOURCE : undefined}
    />
  );
}
