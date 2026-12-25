'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { buildLocalPortfolioHoldings } from '@/lib/local-dashboard';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT, type LocalHolding } from '@/lib/local-portfolio';
import type { ClosesBySymbol } from '@/lib/portfolio-lines';
import { holdingsKey, requestHoldingActions, type ActionsBySymbol } from '@/lib/request-holding-actions';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { forgetPortfolioFrame, requestPortfolioFrame, type FrameMarket } from '@/lib/request-portfolio-frame';
import { indexOrStocksPage, type IndexOrStocksPage } from '@/lib/true-return/index-or-stocks-page';
import { readSold } from '@/lib/true-return/read-sold';
import type { SoldShares } from '@/lib/true-return/sold-shares';
import { useDeviceCurrency } from '@/lib/use-device-currency';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

/** How long this device's prices and split checks may take before the page goes on without them. */
const WAIT_MS = 8000;

/**
 * The reader's own holdings: the account's, or this device's for everyone else. Never the sample, so a visitor on Look
 * around sees their own or is told there are none.
 */
function useOwnBook(data: DashboardData) {
  const account = data.mode === 'supabase' && data.generatedFrom === 'supabase' && !data.lookAround;
  const quotes = useSoloQuotes(data.signals, !account);
  const deviceCurrency = useDeviceCurrency(!account);
  /** Null until this device's copy has been read. */
  const [local, setLocal] = useState<LocalHolding[] | null>(null);
  const [waited, setWaited] = useState(false);

  useEffect(() => {
    if (account) return;
    const sync = () => setLocal(loadLocalHoldings());
    sync();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    const timer = window.setTimeout(() => setWaited(true), WAIT_MS);
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
      window.clearTimeout(timer);
    };
  }, [account]);

  const holdings = useMemo<PortfolioHolding[]>(
    () => (account ? data.portfolio : local ? buildLocalPortfolioHoldings(local, data.signals, quotes, { awaitSplits: true }) : []),
    [account, data.portfolio, data.signals, local, quotes],
  );
  // The price read writes an entry for every held name when it ends, priced or not.
  const waiting = !account && (local === null || (!waited && (local.some(({ symbol }) => !quotes[symbol]) || holdings.some(({ splitCheck }) => splitCheck === 'pending'))));
  return { account, holdings, base: data.baseCurrency ?? deviceCurrency ?? null, waiting };
}

interface Read {
  /** The names it was read for. */
  held: string;
  sold: SoldShares | null;
  market: FrameMarket | null;
  actions: ActionsBySymbol | null;
  closes: ClosesBySymbol | null;
}

/** What the page shows, null while it is being read, with the holdings behind it and a way to read again. */
export function useIndexOrStocks(data: DashboardData): { page: IndexOrStocksPage | null; holdings: PortfolioHolding[]; again: () => void } {
  const { account, holdings, base, waiting } = useOwnBook(data);
  const signedIn = data.mode === 'supabase';
  const held = holdingsKey(holdings);
  const [read, setRead] = useState<Read | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (waiting || data.unavailable) return;
    let live = true;
    // All of it before anything is drawn, so no figure changes its basis on screen.
    const load = async (): Promise<Read> => {
      const sales = await readSold(account);
      const names = holdingsKey([...held.split(',').filter(Boolean), ...(sales?.symbols ?? [])].map((symbol) => ({ symbol })));
      const [market, actions, closes] = names
        ? await Promise.all([requestPortfolioFrame(), requestHoldingActions(names, signedIn), requestHoldingCloses(names, '5y')])
        : [null, null, null];
      return { held, sold: sales?.shares(actions) ?? null, market, actions, closes };
    };
    void load().then((next) => {
      if (live) setRead(next);
    });
    return () => {
      live = false;
    };
  }, [account, attempt, data.unavailable, held, signedIn, waiting]);

  const again = useCallback(() => {
    forgetPortfolioFrame();
    setRead(null);
    setAttempt((count) => count + 1);
  }, []);

  const page = useMemo<IndexOrStocksPage | null>(() => {
    if (data.unavailable) return { kind: 'failed', why: 'prices' };
    if (waiting || !read || read.held !== held) return null;
    return indexOrStocksPage({ holdings, base, sold: read.sold, market: read.market, actions: read.actions, closes: read.closes });
  }, [base, data.unavailable, held, holdings, read, waiting]);

  return { page, holdings, again };
}
