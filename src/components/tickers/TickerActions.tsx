'use client';

import { Plus } from 'lucide-react';
import { HandsOver } from '@/components/HandsOver';
import { Action, ICON, TextAction } from '@/components/ScreenKit';
import type { TickerPageMode } from '@/lib/ticker-screen';
import { tradeCheckHref } from '@/lib/trade-check';
import { useWatchlistAdd } from '@/lib/use-watchlist-add';

/**
 * The ticker page's two buttons (mockups/ticker.html): "Add to watchlist", the page's one gradient,
 * and the quiet "Log a trade". Once the name is on the watchlist the first becomes the quiet "On your
 * watchlist", and nothing on the page is gradient.
 *
 * With `check`, a text link under them opens the trade check on Portfolio with this stock in it. The page asks for it
 * only when the reader has a holding, because Portfolio shows the check beside the holdings: with none the link would
 * open a page that has no check on it. The stock is handed over, never put in the address.
 */
export function TickerActions({ symbol, watching: onAccountList, mode, check = false }: { symbol: string; watching: boolean; mode: TickerPageMode; check?: boolean }) {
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
      {check ? (
        <HandsOver to="trade-check" symbol={symbol} className="flex w-full">
          <TextAction href={tradeCheckHref()} label="Check a trade first" ariaLabel={`Check a trade in ${symbol} first`} />
        </HandsOver>
      ) : null}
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
