'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { usePretendTradeHost } from '@/components/practice/PretendTradeHost';
import { PretendTradeSheet } from '@/components/practice/PretendTradeSheet';
import { Action } from '@/components/ScreenKit';
import type { PaperIdea } from '@/lib/trading/paper-idea';

/** A plan's own numbers. The levels are in the share's own currency, or left out when they are in another one. */
export interface PlanToTry {
  /** Left out for a plan of less than one share: the sheet then asks for an amount. */
  shares?: number;
  stop?: number;
  target?: number;
}

/**
 * "Try it with pretend money", the first step any idea offers. This is the first of its two taps: it opens the
 * sheet, and the second tap buys. Place it on its own line under a screen's other buttons. No name goes in an
 * address, and nothing is asked of the server until it is pressed. On Home the page holds the sheet, so it stays open
 * when Home changes between one column and two (PretendTradeHost).
 */
export function TryWithPretendMoney({ symbol, cameFrom, plan }: { symbol: string; cameFrom: PaperIdea['cameFrom']; plan?: PlanToTry }) {
  const [open, setOpen] = useState(false);
  const openOnPage = usePretendTradeHost();
  return (
    <>
      <div data-try-pretend={symbol} className="grid">
        <Action quiet wide onClick={() => (openOnPage ? openOnPage({ symbol, cameFrom, plan }) : setOpen(true))}>
          Try it with pretend money
        </Action>
      </div>
      {/* Drawn at the page root: a frosted card would otherwise hold the fixed sheet inside itself. */}
      {open ? createPortal(<PretendTradeSheet symbol={symbol} cameFrom={cameFrom} plan={plan} onClose={() => setOpen(false)} />, document.body) : null}
    </>
  );
}
