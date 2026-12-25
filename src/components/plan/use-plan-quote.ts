import { useEffect, useState } from 'react';
import type { MarketQuote } from '@/lib/market/quote';
import { NOT_COVERED, requestTickerLookup } from '@/lib/request-quote';

/** A looked-up price, with the listing it is for: a bare "CBA" is answered as CBA.AX. */
export interface PlanQuote {
  symbol: string;
  price: number;
  currency: string;
  asOf: string | null;
  sessionDate: string | null;
  source: string;
}

interface Answer {
  asked: string;
  quote: PlanQuote | null;
  /** Why there is no price. Null with one. */
  why: string | null;
}

const unread = (symbol: string) => `${symbol}'s price could not be read just now.`;

function answerOf(asked: string, body: Partial<MarketQuote> | null): Answer {
  if (body?.valid && typeof body.price === 'number' && body.price > 0 && body.currency) {
    return {
      asked,
      why: null,
      quote: { symbol: (body.symbol ?? asked).toUpperCase(), price: body.price, currency: body.currency, asOf: body.asOf ?? null, sessionDate: body.sessionDate ?? null, source: body.source ?? 'Yahoo Finance' },
    };
  }
  // Only the source's own "nothing under this symbol" is no price. A read that did not come back is not that.
  return { asked, quote: null, why: body?.retired ? NOT_COVERED : body?.notFound ? 'Lyra has no price for this name.' : unread(asked) };
}

/**
 * The price of a name outside the scan, from the same read its own page uses. The ticker goes in the request's
 * body, never in a web address. Pass null for a name the scan has priced: nothing is asked.
 */
export function usePlanQuote(symbol: string | null, account: boolean): { quote: PlanQuote | null; why: string | null; reading: boolean; retry: () => void } {
  const [tries, setTries] = useState(0);
  const retry = () => setTries((count) => count + 1);
  const [answer, setAnswer] = useState<Answer | null>(null);
  useEffect(() => {
    if (!symbol) return;
    const controller = new AbortController();
    setAnswer(null);
    requestTickerLookup(symbol, account, controller.signal)
      .then((response) => response.json() as Promise<Partial<MarketQuote> | null>)
      .catch(() => null)
      .then((body) => {
        if (!controller.signal.aborted) setAnswer(answerOf(symbol, body));
      });
    return () => controller.abort();
  }, [symbol, account, tries]);
  if (!symbol) return { quote: null, why: null, reading: false, retry };
  // An answer for the name before this one is not this name's price.
  return answer?.asked === symbol ? { quote: answer.quote, why: answer.why, reading: false, retry } : { quote: null, why: `Reading the price of ${symbol}...`, reading: true, retry };
}
