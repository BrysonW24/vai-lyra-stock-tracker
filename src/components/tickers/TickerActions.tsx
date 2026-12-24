'use client';

import { Plus } from 'lucide-react';
import { HandsOver } from '@/components/HandsOver';
import { Action, ICON } from '@/components/ScreenKit';
import type { TickerPageMode } from '@/lib/ticker-screen';
import { useWatchlistAdd } from '@/lib/use-watchlist-add';

/**
 * The ticker page's two buttons (mockups/ticker.html): "Add to watchlist", the page's one gradient,
 * and the quiet "Log a trade". Once the name is on the watchlist the first becomes the quiet "On your
 * watchlist", and nothing on the page is gradient.
 */
export function TickerActions({ symbol, watching: onAccountList, mode }: { symbol: string; watching: boolean; mode: TickerPageMode }) {
  const { watching, busy, problem, add, place, said } = useWatchlistAdd(symbol, onAccountList, mode);

  return (
    <div ref={place} className="flex flex-wrap items-center gap-[8px]" data-testid="ticker-actions">
      {watching ? (
        <Action quiet href="/watchlist" className="flex-1">
          On your watchlist
        </Action>
      ) : (
        <Action onClick={add} disabled={busy} className="flex-1">
          <Plus aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
          Add to watchlist
        </Action>
      )}
      {/* The trade log opens its form with this stock filled in. */}
      <HandsOver to="trade" symbol={symbol}>
        <Action quiet href="/trades">
          Log a trade
        </Action>
      </HandsOver>
      {problem ? (
        <p role="alert" className="w-full text-sm text-negative">
          {problem}
        </p>
      ) : null}
      {/* For a screen reader: the button has just become a link. Always here, so the words are heard when they arrive. */}
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  );
}
