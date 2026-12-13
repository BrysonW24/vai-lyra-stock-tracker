import type { SignalRow } from '@/types/scanner';
import { FigureSource } from '@/components/FigureSource';
import { isStoredRead } from '@/lib/bar-basis';
import type { FigureSourceText } from '@/lib/figures/sources';

// The expert Home setup row shows these figures together. One note gives their shared
// bar basis and read time without squeezing four separate controls into a table cell.
const DAILY: FigureSourceText = {
  source: 'Yahoo Finance daily price and volume bars read by Lyra.',
  how: 'MACD: the 12/26-bar average gap minus its 9-bar signal line. Volume: latest bar divided by its 20-bar average. Low: close above the 60-bar low. Score change: current score minus the previous daily-bar score; missing history displays zero change.',
  age: 'The data time is when Lyra read the daily bars. An open-session volume bar may be incomplete.',
};

const STORED: FigureSourceText = {
  source: 'Lyra’s saved hourly market bars. The original provider and read time were not stored with these figures.',
  how: 'MACD uses hourly 12/26/9-bar averages; volume compares the latest hourly bar with its 20-bar average; low is above the 60-hourly-bar low. Score change compares saved scans, which may be more than an hour apart; missing history can display zero change.',
  age: 'The saved candle time is the bar opening time, not the source read time.',
};

export function HomeResearchFigureSource({ signal, solo, large = false }: { signal: SignalRow; solo: boolean; large?: boolean }) {
  const sample = signal.sample === true || (solo && signal.scoredOn !== 'daily');
  return (
    <FigureSource
      id="A09"
      label={`the research behind ${signal.symbol}`}
      asOf={!sample && signal.scoredOn === 'daily' ? signal.lastUpdated : null}
      sample={sample}
      sourceText={isStoredRead(signal, solo) ? STORED : DAILY}
      fixed
      large={large}
    />
  );
}
