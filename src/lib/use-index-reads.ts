'use client';

import { useEffect, useState } from 'react';
import type { ClosesRange } from '@/lib/market/daily-closes';
import type { ClosesBySymbol } from '@/lib/portfolio-lines';
import { holdingsKey, requestHoldingActions, type ActionsBySymbol } from '@/lib/request-holding-actions';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { requestPortfolioFrame, type FrameMarket } from '@/lib/request-portfolio-frame';
import type { PortfolioHolding } from '@/types/scanner';

export interface IndexReads {
  loading: boolean;
  /** The index's closes and the day's exchange rate. Null while reading, and when the read failed. */
  market: FrameMarket | null;
  actions: ActionsBySymbol | null;
  /** The holdings' daily closes over the range asked for. Null while reading, and when none could be read. */
  closes: ClosesBySymbol | null;
}

/**
 * What a picture of your holdings against the index is drawn from, read once for every card on a page that
 * draws one (each request is shared). Pass no holdings and nothing is asked for.
 */
export function useIndexReads(holdings: PortfolioHolding[], range: ClosesRange, account: boolean): IndexReads {
  const held = holdingsKey(holdings);
  const [base, setBase] = useState<{ market: FrameMarket | null; actions: ActionsBySymbol | null } | null>(null);
  const [closes, setCloses] = useState<Partial<Record<ClosesRange, { key: string; read: ClosesBySymbol | null }>>>({});

  useEffect(() => {
    if (!held) return undefined;
    let live = true;
    // Both before anything is drawn, so the comparison never changes its basis while it is being read.
    Promise.all([requestPortfolioFrame(), requestHoldingActions(held, account)]).then(([market, actions]) => {
      if (live) setBase({ market, actions });
    });
    return () => {
      live = false;
    };
  }, [held, account]);

  useEffect(() => {
    if (!held) return undefined;
    let live = true;
    requestHoldingCloses(held, range).then((read) => {
      if (live) setCloses((kept) => ({ ...kept, [range]: { key: held, read } }));
    });
    return () => {
      live = false;
    };
  }, [held, range]);

  const read = closes[range]?.key === held ? closes[range]! : null;
  return { loading: Boolean(held) && (base === null || read === null), market: base?.market ?? null, actions: base?.actions ?? null, closes: read?.read ?? null };
}
