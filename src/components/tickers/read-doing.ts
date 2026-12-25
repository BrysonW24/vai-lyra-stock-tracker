import { cache } from 'react';
import { doingViews, indexFor, type Closes, type DoingView } from '@/components/tickers/how-it-is-doing';
import { numberDots, type NumberedDots } from '@/components/tickers/numbered-dots';
import type { NewItem } from '@/components/tickers/what-is-new';
import { readDailyCloses } from '@/lib/market/daily-closes';

export interface Doing {
  own: Closes;
  indexName: string;
  /** Its market's index. Null when there is none to set it beside, or it did not come back. */
  market: Closes | null;
  /** Every span its closes cover, shortest first. Empty for a stock listed under a month ago. */
  views: DoingView[];
}

/**
 * One stock's daily closes and its market's index, read once a page: How it is doing draws them, and What is new
 * numbers its rows from them. The five-year read is asked for because a one-year read starts a day after the day a
 * year is measured from. Null when the stock's own closes did not come back.
 */
export const readDoing = cache(async (symbol: string): Promise<Doing | null> => {
  const index = indexFor(symbol);
  const [own, market] = await Promise.all([
    readDailyCloses(symbol, '5y').catch(() => null),
    index ? readDailyCloses(index.symbol, '5y').catch(() => null) : null,
  ]);
  return own ? { own, indexName: index?.name ?? '', market, views: doingViews(symbol, own, index?.name ?? '', market) } : null;
});

/** The dots on the line and the number each row starts with. Both cards ask this of the same two reads, so they always match. */
export function dotsFor(symbol: string, doing: Doing | null, items: readonly NewItem[]): NumberedDots {
  return doing ? numberDots(items, doing.views[doing.views.length - 1], doing.own, symbol) : { dots: [], rows: {} };
}
