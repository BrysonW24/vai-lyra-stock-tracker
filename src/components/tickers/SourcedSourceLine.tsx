import { PriceSourceLine } from '@/components/tickers/PriceSourceLine';
import { readNewRows } from '@/components/tickers/read-new';
import { sourcesOf } from '@/components/tickers/what-is-new';

/** The source line with the sources of What is new's rows, once the stored read is back. It is the card's own read. */
export async function SourcedSourceLine({ symbol, readAt }: { symbol: string; readAt: string | null }) {
  return <PriceSourceLine readAt={readAt} also={sourcesOf(await readNewRows(symbol))} />;
}
