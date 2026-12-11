'use client';

import { useEffect, useState } from 'react';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { ownedLine, type OwnedLine } from '@/components/OwnedNotScored';
import { requestTickerLookup } from '@/lib/request-quote';
import { formatCurrency } from '@/lib/format';

interface Lookup {
  valid: boolean;
  price?: number | null;
  currency?: string | null;
  name?: string | null;
}

/**
 * Any company can be opened: a name Lyra does not score still shows its name and the exchange's own price,
 * read in the browser, and says plainly that there is no score or chart for it (row 530). A name the reader
 * holds shows the richer "You hold this" card instead, so this stays quiet then.
 */
export function NotScannedPrice({ symbol, accountLots = [] }: { symbol: string; accountLots?: OwnedLine[] }) {
  const [held, setHeld] = useState<boolean | null>(null);
  const [quote, setQuote] = useState<Lookup | null>(null);

  useEffect(() => {
    const read = () =>
      setHeld(
        accountLots.length > 0
          ? true
          : ownedLine(symbol, loadLocalHoldings()) !== null,
      );
    read();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, read);
    return () => window.removeEventListener(PORTFOLIO_CHANGED_EVENT, read);
  }, [symbol, accountLots.length]);

  useEffect(() => {
    if (held !== false) return;
    let live = true;
    requestTickerLookup(symbol)
      .then((res) => res.json())
      .then((body: Lookup) => live && setQuote(body))
      .catch(() => live && setQuote({ valid: false }));
    return () => {
      live = false;
    };
  }, [symbol, held]);

  if (held !== false) return null;
  const price = quote?.valid && typeof quote.price === 'number' && quote.price > 0 ? quote.price : null;
  return (
    <div className="mt-4 rounded-cell border border-line-strong bg-panel p-3 text-left" data-testid="not-scanned-price">
      <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Price only</p>
      <p className="mt-1 text-sm text-ink">
        {quote === null ? (
          `Reading the price of ${symbol}...`
        ) : price !== null ? (
          <>
            {quote?.name ? `${quote.name} (${symbol})` : symbol} is {formatCurrency(price, quote?.currency ?? 'USD')}.
          </>
        ) : (
          `${symbol}'s price could not be read just now.`
        )}
      </p>
      <p className="mt-1 text-[12px] leading-5 text-ink-2">
        Lyra does not score {symbol}, so there is no score, RSI or chart here. The price is the exchange&apos;s own quote, read in your browser.
      </p>
    </div>
  );
}
