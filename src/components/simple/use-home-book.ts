'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { buildLocalPortfolioHoldings, type LocalQuotes } from '@/lib/local-dashboard';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT, type LocalHolding } from '@/lib/local-portfolio';
import { WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { useDeviceCurrency } from '@/lib/use-device-currency';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

/** How long a Solo price read may take before the book says what it could not read. */
export const PRICE_WAIT_MS = 8000;

/** The last good read of a held name, kept while its price is read again. */
export type PriorQuote = { symbol: string; price: number; currency: string; asOf?: string | null; sessionDate?: string; source?: string };

function datedQuote(symbol: string, quote?: LocalQuotes[string]): PriorQuote | null {
  if (!quote || !Number.isFinite(quote.price) || (quote.price ?? 0) <= 0 || !quote.currency) return null;
  if (!(quote.asOf && Number.isFinite(Date.parse(quote.asOf))) && !(quote.sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(quote.sessionDate))) return null;
  return { symbol, price: quote.price!, currency: quote.currency, asOf: quote.asOf, sessionDate: quote.sessionDate, source: quote.source };
}

/**
 * The read of the reader's book that Home's portfolio cards share: Your portfolio (SimpleBook) and What moved your
 * portfolio today (SimpleMoved). Moved here from SimpleBook as it stood, so both cards wait for the same things and
 * work from the same holdings and prices.
 *
 * `reading` is true until this device's copy has been read and, in Solo, until the first price read and the share
 * count checks have ended or the wait is over. Nothing is stated before then.
 */
export function useHomeBook(data: DashboardData) {
  const soloMode =
    data.mode === 'solo' ? true : data.mode === 'supabase' ? false : !isSupabaseConfigured();
  // A signed-in read is the truth as rendered; anything else waits for this device's copy.
  const serverIsTruth = !soloMode && data.generatedFrom === 'supabase';
  /** This device's holdings; null until they have been read. */
  const [local, setLocal] = useState<LocalHolding[] | null>(null);
  const [waitedLongEnough, setWaitedLongEnough] = useState(false);

  const quotes = useSoloQuotes(data.signals, soloMode);
  const deviceCurrency = useDeviceCurrency(soloMode);
  const quotesRef = useRef(quotes);
  quotesRef.current = quotes;
  const [refreshing, setRefreshing] = useState(false);
  const [prior, setPrior] = useState<Record<string, PriorQuote>>({});
  const refreshStart = useRef<LocalQuotes | null>(null);

  useEffect(() => {
    if (!soloMode) return;
    const start = () => {
      const previous = quotesRef.current;
      const held = loadLocalHoldings();
      setPrior((before) => {
        const next: Record<string, PriorQuote> = {};
        for (const holding of held) {
          const retained = datedQuote(holding.symbol, previous[holding.symbol]) ?? before[holding.symbol];
          if (retained) next[holding.symbol] = retained;
        }
        return next;
      });
      refreshStart.current = previous;
      setRefreshing(true);
    };
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, start);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, start);
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, start);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, start);
    };
  }, [soloMode]);

  useEffect(() => {
    if (refreshStart.current && quotes !== refreshStart.current) {
      refreshStart.current = null;
      setRefreshing(false);
    }
  }, [quotes]);

  useEffect(() => {
    const sync = () => setLocal(loadLocalHoldings());
    sync();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    return () => window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
  }, []);

  const localRead = serverIsTruth || local !== null;
  const visibleQuotes = useMemo(() => {
    if (!refreshing || !local) return quotes;
    const next = { ...quotes };
    for (const holding of local) delete next[holding.symbol];
    return next;
  }, [quotes, refreshing, local]);
  const priorRows = (local ?? []).map((holding) => prior[holding.symbol]).filter((row): row is PriorQuote => Boolean(row));
  const holdings = useMemo<PortfolioHolding[]>(
    () =>
      local && (soloMode || (data.generatedFrom !== 'supabase' && local.length > 0))
        ? buildLocalPortfolioHoldings(local, data.signals, visibleQuotes, { awaitSplits: soloMode })
        : data.portfolio,
    [local, soloMode, data.portfolio, data.signals, data.generatedFrom, visibleQuotes],
  );

  useEffect(() => {
    if (!soloMode) return;
    const timer = window.setTimeout(() => setWaitedLongEnough(true), PRICE_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [soloMode]);

  // The quote read writes an entry for every held name when it ends, priced or not.
  const pricesPending = soloMode && !waitedLongEnough && (local ?? []).some((holding) => !visibleQuotes[holding.symbol]);
  // A share count still being checked is waited for, but never past the price wait.
  const splitsPending = !waitedLongEnough && soloMode && holdings.some((h) => h.splitCheck === 'pending');

  return { soloMode, local, localRead, refreshing, priorRows, visibleQuotes, holdings, deviceCurrency, reading: !localRead || pricesPending || refreshing || splitsPending };
}
