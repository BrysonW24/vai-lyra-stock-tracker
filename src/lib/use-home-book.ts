'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { buildLocalPortfolioHoldings, type LocalQuotes } from '@/lib/local-dashboard';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT, type LocalHolding } from '@/lib/local-portfolio';
import { WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import { bookOf, isPriced, splitUnresolved, type Book } from '@/lib/portfolio-totals';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { useDeviceCurrency } from '@/lib/use-device-currency';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

/** How long a Solo price read may take before the book says what it could not read. */
export const PRICE_WAIT_MS = 8000;

const NO_QUOTES: LocalQuotes = {};

/** The last good read of a held name, kept while its price is read again. */
export type PriorQuote = { symbol: string; price: number; currency: string; asOf?: string | null; sessionDate?: string; source?: string };

function datedQuote(symbol: string, quote?: LocalQuotes[string]): PriorQuote | null {
  if (!quote || !Number.isFinite(quote.price) || (quote.price ?? 0) <= 0 || !quote.currency) return null;
  if (!(quote.asOf && Number.isFinite(Date.parse(quote.asOf))) && !(quote.sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(quote.sessionDate))) return null;
  return { symbol, price: quote.price!, currency: quote.currency, asOf: quote.asOf, sessionDate: quote.sessionDate, source: quote.source };
}

/**
 * Where the read of the book has got to. `unvalued` is a book with a holding that has no price, or whose share
 * count is unclear for every holding: no total is made for it.
 */
export type HomeBookState = 'unavailable' | 'reading' | 'empty' | 'unvalued' | 'valued';

export interface HomeBook {
  state: HomeBookState;
  soloMode: boolean;
  /** This device's holdings have been read, or the server's are the truth. */
  localRead: boolean;
  /** The reader has just changed the book, and its prices are being read again. */
  refreshing: boolean;
  priorRows: PriorQuote[];
  /** This device's own price reads. Empty for an account, whose holdings come priced. */
  quotes: LocalQuotes;
  holdings: PortfolioHolding[];
  /** The holdings a total can count: all but the ones whose share count is unclear after a split. */
  counted: PortfolioHolding[];
  unresolved: PortfolioHolding[];
  unpriced: PortfolioHolding[];
  /** The total of `counted`. Shown only when the state is `valued`. */
  book: Book;
  /**
   * The dashboard with the currency the total is counted in: the account's, or the one chosen on this device.
   * The move sums (lib/home-book) take this, so the day before is counted the same way as the total.
   */
  own: DashboardData;
}

/**
 * The reader's book as Home's cards read it: an account's from the server, or this device's own copy with the
 * prices it reads. One reading for every card that draws the book, so two cards never tell two stories.
 */
export function useHomeBook(data: DashboardData): HomeBook {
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

  // A holding whose share count is unclear after a split has no value. It is left out and named, and
  // the rest of the book keeps its total and its change: one unclear holding does not blank them.
  const unresolved = holdings.filter(splitUnresolved);
  const counted = holdings.filter((h) => !splitUnresolved(h));
  const unpriced = counted.filter((h) => !isPriced(h));
  // A share count still being checked is waited for, but never past the price wait.
  const splitsPending = !waitedLongEnough && soloMode && holdings.some((h) => h.splitCheck === 'pending');
  const state: HomeBookState = data.unavailable
    ? 'unavailable'
    : !localRead || pricesPending || refreshing || splitsPending
      ? 'reading'
      : holdings.length === 0
        ? 'empty'
        : unpriced.length > 0 || counted.length === 0
          ? 'unvalued'
          : 'valued';

  // The total and its move in one currency: the account's, or the one chosen on this device.
  const own = useMemo(() => ({ ...data, baseCurrency: data.baseCurrency ?? deviceCurrency }), [data, deviceCurrency]);

  return {
    state,
    soloMode,
    localRead,
    refreshing,
    priorRows,
    quotes: soloMode ? visibleQuotes : NO_QUOTES,
    holdings,
    counted,
    unresolved,
    unpriced,
    book: bookOf(own, counted),
    own,
  };
}
