'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';

interface YourBookOnNameProps {
  symbol: string;
  /** The page's data mode: in Solo the book lives in this browser, so it is read here, not on the server. */
  mode: 'demo' | 'solo' | 'supabase';
  /** Lots the signed-in book holds of this name (0 when none, and always 0 in Solo: read on the device). */
  heldLots: number;
  /** The signed-in watchlist has a rule on this name. */
  watching: boolean;
}

const LINK = 'inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2';

/**
 * What the reader already has on this name, said where they are reading about it (board row 574): a
 * holding and a watch rule, each with the way to its own screen. No figure is printed: a share count
 * or level here could disagree with the screen it links to (an old count before its splits are read).
 */
export function YourBookOnName({ symbol, mode, heldLots, watching }: YourBookOnNameProps) {
  const [local, setLocal] = useState<{ lots: number; watching: boolean } | null>(null);

  useEffect(() => {
    if (mode !== 'solo') return;
    const read = () => {
      const upper = symbol.toUpperCase();
      setLocal({
        lots: loadLocalHoldings().filter((h) => h.symbol.toUpperCase() === upper).length,
        watching: loadLocalWatchlist().some((w) => w.symbol.toUpperCase() === upper),
      });
    };
    read();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, read);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, read);
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, read);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, read);
    };
  }, [mode, symbol]);

  const lots = mode === 'solo' ? (local?.lots ?? 0) : heldLots;
  const watched = mode === 'solo' ? (local?.watching ?? false) : watching;
  if (lots === 0 && !watched) return null;

  return (
    <div className="terminal-panel flex flex-wrap items-center gap-x-4 gap-y-0 rounded-panel px-3 py-1 text-xs text-ink-2" data-testid="your-book-on-name">
      {lots > 0 ? (
        <p>
          You hold {symbol}{lots > 1 ? ` (${lots} lots)` : ''}.{' '}
          <Link href="/portfolio" className={LINK}>
            See it in Portfolio
          </Link>
        </p>
      ) : null}
      {watched ? (
        <p>
          You have a watch rule on {symbol}.{' '}
          <Link href="/watchlist" className={LINK}>
            See it in Watchlist
          </Link>
        </p>
      ) : null}
    </div>
  );
}
