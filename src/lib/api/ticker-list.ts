import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { readJsonCapped } from '@/lib/api/body';
import { isTickerSymbol } from '@/lib/recent-tickers';
import { normaliseSymbol } from '@/lib/symbols';

/** The thirty longest tickers are under 1 KB. A page that sends its whole list fits about five hundred. */
export const TICKER_LIST_BYTES = 8 * 1024;
/** How many a request is answered for. A longer list is not refused: the first thirty are read. */
const MAX_TICKERS = 30;

const listSchema = z
  .object({ symbols: z.array(z.unknown()).catch([]), range: z.unknown() })
  .catch({ symbols: [], range: undefined });
const tickerSchema = z.string().max(20).transform(normaliseSymbol).refine(isTickerSymbol);

/** The tickers a public lookup asks about, each once. An empty or unreadable request asks about none. */
export async function readTickerList(request: NextRequest): Promise<{ tooLarge: boolean; symbols: string[]; range?: unknown }> {
  const { body, tooLarge = false } = await readJsonCapped<unknown>(request, TICKER_LIST_BYTES);
  const { symbols, range } = listSchema.parse(body);
  const tickers = symbols.slice(0, MAX_TICKERS).flatMap((raw) => {
    const ticker = tickerSchema.safeParse(raw);
    return ticker.success ? [ticker.data] : [];
  });
  return { tooLarge, symbols: [...new Set(tickers)], range };
}
