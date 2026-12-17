'use client';

import type { BriefingBook } from '@/lib/updates/book';
import { useEffect, useState } from 'react';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';

/** The symbols this device's book names - its holdings, then its watchlist - upper case, once each. */
export function deviceSymbols(): string[] {
  const symbols = [...loadLocalHoldings().map((holding) => holding.symbol), ...loadLocalWatchlist().map((item) => item.symbol)];
  return [...new Set(symbols.map((symbol) => symbol.toUpperCase()).filter(Boolean))];
}

/**
 * The book kept on this device, read in the browser and kept current: it re-reads when the book
 * changes here or in another tab. Empty on the server and on the first render, so the page that
 * uses it renders the same markup on both sides and personalises after hydration.
 */
export function useDeviceSymbols(enabled = true): string[] {
  const [symbols, setSymbols] = useState<string[]>([]);
  useEffect(() => {
    if (!enabled) return undefined;
    const sync = () => setSymbols(deviceSymbols());
    sync();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [enabled]);
  return symbols;
}

/** The symbols to order by for this reader. Empty when there is no book. */
export function useBookSymbols(book: BriefingBook = { mode: 'none' }): string[] {
  const device = useDeviceSymbols(book.mode === 'device');
  if (book.mode === 'account') return book.symbols;
  return book.mode === 'device' ? device : [];
}
