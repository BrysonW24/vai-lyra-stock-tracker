import { isRetired } from '@/lib/retired-symbols';
import { tickerPageState, type TickerPageState } from '@/lib/scan-coverage';

/** The stock page's own test for a name it can open, with the names retired by hand, as an opened listing asks it. */
export async function tickerPagesFor(symbols: readonly string[], scan: Parameters<typeof tickerPageState>[1]): Promise<Record<string, TickerPageState>> {
  return Object.fromEntries(
    await Promise.all(symbols.map(async (symbol) => {
      const state = tickerPageState(symbol, scan);
      return [symbol, state === 'scanned' && (await isRetired(symbol)) ? 'not-scanned' : state] as const;
    })),
  );
}
