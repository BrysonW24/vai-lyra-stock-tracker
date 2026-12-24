'use client';

import { useEffect, useMemo, useState } from 'react';
import { seriesSlots, type SeriesSlot } from '@/components/ScreenKitCharts';
import type { ClosesRange } from '@/lib/market/daily-closes';
import { firstSpan } from '@/lib/portfolio-first-card';
import { namesBySize, rangeFor, type ClosesBySymbol, type LineSpan } from '@/lib/portfolio-lines';
import { holdingsKey, requestHoldingActions, type ActionsBySymbol } from '@/lib/request-holding-actions';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { requestPortfolioFrame, type FrameMarket } from '@/lib/request-portfolio-frame';
import type { PortfolioHolding } from '@/types/scanner';

/** What every chart on Portfolio is drawn from: one period, one read of the daily prices, one colour a holding. */
export interface BookLines {
  span: LineSpan;
  setSpan: (span: LineSpan) => void;
  /** The index and the day's rate. Null while they are read, and when they could not be. */
  market: FrameMarket | null;
  actions: ActionsBySymbol | null;
  /** The daily prices for `span`. Null while they are read, and when they could not be. */
  closes: ClosesBySymbol | null;
  /** The daily prices for `span` are still being read. */
  readingCloses: boolean;
  /** Those, or the index, are still being read. */
  loading: boolean;
  slots: Map<string, SeriesSlot>;
}

/**
 * The page's one period and the reads its charts share, so a period picked on the first card changes every chart
 * and a holding keeps its colour in all of them. Pass no holdings until they are known and priced: nothing is read.
 */
export function useBookLines(holdings: PortfolioHolding[], account: boolean): BookLines {
  const held = holdingsKey(holdings);
  // Not settled until the reader picks: the holdings can arrive after the page does.
  const [picked, setSpan] = useState<LineSpan | null>(null);
  const span = picked ?? firstSpan(holdings);
  const range = rangeFor(span);
  const [base, setBase] = useState<{ key: string; market: FrameMarket | null; actions: ActionsBySymbol | null } | null>(null);
  const [closes, setCloses] = useState<Partial<Record<ClosesRange, { key: string; read: ClosesBySymbol | null }>>>({});

  useEffect(() => {
    if (!held) return undefined;
    let live = true;
    // Both before anything is drawn, so the comparison never changes its basis while it is being read.
    Promise.all([requestPortfolioFrame(), requestHoldingActions(held, account)]).then(([market, actions]) => {
      if (live) setBase({ key: held, market, actions });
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

  const known = base?.key === held ? base : null;
  const read = closes[range]?.key === held ? closes[range]! : null;
  const rate = known?.market?.audPerUsd ?? null;
  // From every holding, so a picture that leaves one out keeps the rest.
  const slots = useMemo(() => seriesSlots(namesBySize(holdings, rate)), [holdings, rate]);
  return {
    span,
    setSpan,
    market: known?.market ?? null,
    actions: known?.actions ?? null,
    closes: read?.read ?? null,
    readingCloses: read === null,
    loading: known === null || read === null,
    slots,
  };
}
