'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CardErrorBoundary } from '@/components/CardErrorBoundary';
import { PretendTradeSheet } from '@/components/practice/PretendTradeSheet';
import type { PlanToTry } from '@/components/practice/TryWithPretendMoney';
import type { PaperIdea } from '@/lib/trading/paper-idea';

/** What a "Try it with pretend money" button opens the sheet for. */
export interface TryAsked {
  symbol: string;
  cameFrom: PaperIdea['cameFrom'];
  plan?: PlanToTry;
}

/** Null where the page never builds its cards again: the button then holds its own sheet. */
const PretendTradeHostContext = createContext<((asked: TryAsked) => void) | null>(null);

export function usePretendTradeHost(): ((asked: TryAsked) => void) | null {
  return useContext(PretendTradeHostContext);
}

/**
 * Holds the pretend-money sheet for a page that builds its cards again while it is open. Home does: its cards move
 * between one column and two at 1100px (a window made narrower, a tablet turned), and a sheet held by a card would go
 * with it, taking the amount picked and the answer to a buy already sent. Held here, it stays as it is.
 */
export function PretendTradeHost({ children }: { children: ReactNode }) {
  const [asked, setAsked] = useState<TryAsked | null>(null);
  const opened = useRef<string | null>(null);
  const open = useCallback((next: TryAsked) => {
    opened.current = next.symbol;
    setAsked(next);
  }, []);
  // The sheet hands the keyboard back to the button that opened it. If that button was built again meanwhile, the
  // place is lost, so it goes to the one now in its place.
  useEffect(() => {
    if (asked || !opened.current) return;
    const symbol = opened.current;
    opened.current = null;
    const at = document.activeElement;
    if (at?.isConnected && at !== document.body) return;
    [...document.querySelectorAll<HTMLElement>('[data-try-pretend]')].find((place) => place.dataset.tryPretend === symbol)?.querySelector('button')?.focus();
  }, [asked]);
  return (
    <PretendTradeHostContext.Provider value={open}>
      {children}
      {/* Drawn at the page root, as the button's own is. If it cannot be drawn, the page behind it stays. */}
      {asked
        ? createPortal(
            <CardErrorBoundary>
              <PretendTradeSheet {...asked} onClose={() => setAsked(null)} />
            </CardErrorBoundary>,
            document.body,
          )
        : null}
    </PretendTradeHostContext.Provider>
  );
}
