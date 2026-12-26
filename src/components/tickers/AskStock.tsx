import { AskAbout } from '@/components/chat/AskAbout';
import { askStock } from '@/components/chat/card-questions';
import { readNewRows } from '@/components/tickers/read-new';
import type { TickerPageMode } from '@/lib/ticker-screen';

/**
 * "Ask about this" on a stock's page. The question depends on whether Lyra holds dated results for the name, so it
 * waits for the read What is new makes, and the page never asks for it twice.
 */
export async function AskStock({ symbol, mode, reasons }: { symbol: string; mode: TickerPageMode; reasons: boolean }) {
  const rows = await readNewRows(symbol).catch(() => []);
  return <AskAbout ask={askStock({ mode }, symbol, { results: rows.some((row) => row.kind === 'results'), reasons })} />;
}

/** Holds the row's place, so the question is never swapped for another under a thumb. Every scanned stock gets a row. */
export function AskStockLoading() {
  return <div aria-hidden className="min-h-[52px]" />;
}
