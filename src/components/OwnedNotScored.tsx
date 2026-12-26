'use client';

import { useEffect, useState } from 'react';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT, type LocalHolding } from '@/lib/local-portfolio';
import { requestTickerLookup } from '@/lib/request-quote';
import { tradeCurrency } from '@/lib/symbols';
import { quoteWhen } from '@/lib/price-as-of';
import { formatSharePrice, formatShares } from '@/lib/format';
import { kitLabelClass } from '@/components/ScreenKit';

/** What the reader holds of this name: the account's rows (from the server) or this browser's own book. */
export interface OwnedLine {
  quantity: number;
  averagePrice: number;
}

/** Sums the lots of one symbol; null when the reader holds none of it. Pure, so it can be tested. */
export function ownedLine(symbol: string, lots: Array<Pick<LocalHolding, 'symbol' | 'quantity' | 'averageBuyPrice'>>): OwnedLine | null {
  const mine = lots.filter((lot) => lot.symbol.toUpperCase() === symbol.toUpperCase() && lot.quantity > 0);
  if (mine.length === 0) return null;
  const quantity = mine.reduce((sum, lot) => sum + lot.quantity, 0);
  const cost = mine.reduce((sum, lot) => sum + lot.quantity * lot.averageBuyPrice, 0);
  return { quantity, averagePrice: quantity > 0 ? cost / quantity : 0 };
}

interface Lookup {
  valid: boolean;
  price?: number | null;
  currency?: string | null;
  name?: string | null;
  sessionDate?: string;
  asOf?: string | null;
  source?: string;
}

/**
 * On the page of a name Lyra does not score: says the reader HOLDS it, with its price read live and the
 * gain from their own cost, instead of a bare "not in the current scan". The price is the exchange's own
 * quote, never a score; nothing here is a judgement of the stock. `saysNoScore` is false when the page shows a
 * once-a-day score, or could not find out whether there is one.
 */
export function OwnedNotScored({ symbol, accountLots = [], saysNoScore = true }: { symbol: string; accountLots?: OwnedLine[]; saysNoScore?: boolean }) {
  const [owned, setOwned] = useState<OwnedLine | null>(null);
  const [quote, setQuote] = useState<Lookup | null>(null);

  useEffect(() => {
    const read = () => {
      if (accountLots.length > 0) {
        setOwned(ownedLine(symbol, accountLots.map((lot) => ({ symbol, quantity: lot.quantity, averageBuyPrice: lot.averagePrice }))));
      } else {
        setOwned(ownedLine(symbol, loadLocalHoldings()));
      }
    };
    read();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, read);
    return () => window.removeEventListener(PORTFOLIO_CHANGED_EVENT, read);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, accountLots.length]);

  useEffect(() => {
    if (!owned) return;
    let live = true;
    requestTickerLookup(symbol, accountLots.length > 0)
      .then((res) => res.json())
      .then((body: Lookup) => live && setQuote(body))
      .catch(() => live && setQuote({ valid: false }));
    return () => {
      live = false;
    };
  }, [symbol, owned, accountLots.length]);

  if (!owned) return null;
  const price = quote?.valid && typeof quote.price === 'number' && quote.price > 0 ? quote.price : null;
  const currency = tradeCurrency(symbol, quote?.currency);
  const value = price === null ? null : price * owned.quantity;
  const when = quoteWhen({ symbol, asOf: quote?.asOf, sessionDate: quote?.sessionDate });
  const gainPct = price !== null && owned.averagePrice > 0 ? (price / owned.averagePrice - 1) * 100 : null;
  return (
    <div className="terminal-panel rounded-panel p-[16px]" data-testid="owned-not-scored">
      <p className={kitLabelClass}>You hold this</p>
      <p className="mt-1 text-sm text-ink">
        {formatShares(owned.quantity)} shares at an average of {formatSharePrice(owned.averagePrice, currency)}.
        {price !== null && value !== null ? (
          <>
            {' '}{when.live ? 'Now' : `At ${when.at}`} {formatSharePrice(price, currency)} - worth {formatSharePrice(value, currency)}
            {gainPct !== null ? `, ${gainPct >= 0 ? '+' : ''}${gainPct.toFixed(1)}% on your cost` : ''}.
          </>
        ) : quote === null ? (
          ' Reading its price...'
        ) : (
          ' Its price could not be read just now.'
        )}
      </p>
      <p className="mt-1 text-[12px] leading-5 text-ink-2">
        {saysNoScore ? `Lyra does not score ${symbol} (it is outside the names it scans), so there is no score, RSI or chart here. ` : null}
        {quote?.source ? `Source: ${quote.source}.` : 'The price is the exchange’s quote.'}
      </p>
    </div>
  );
}
