'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { DailyRates } from '@/lib/market/aud-per-usd';
import { buildLocalPortfolioHoldings } from '@/lib/local-dashboard';
import { localDayIso } from '@/lib/local-day';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT, type LocalHolding } from '@/lib/local-portfolio';
import { isPriced, splitUnresolved } from '@/lib/portfolio-totals';
import { holdingsKey, requestHoldingActions } from '@/lib/request-holding-actions';
import { requestPortfolioFrame } from '@/lib/request-portfolio-frame';
import { useSoloPricesReading } from '@/lib/solo-prices-reading';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { deviceTimezone } from '@/lib/timezone';
import { readSold } from '@/lib/true-return/read-sold';
import type { SoldShares } from '@/lib/true-return/sold-shares';
import { parcelsOf, type Parcels } from '@/lib/true-return/true-return';
import { readPricesAgain, useSoloQuotes } from '@/lib/use-solo-quotes';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

export interface AfterTaxBook {
  book: Parcels;
  holdings: PortfolioHolding[];
  rates: DailyRates | null;
  today: string;
  /** The sales could not all be read, which is never "no sales". */
  salesUnread: boolean;
  /** The account's holdings could not be read. */
  bookUnread: boolean;
  /** Shares are held and none has a price, though their prices should be there. */
  pricesUnread: boolean;
}

const NO_SALES: SoldShares = { parcels: [], leftOut: [], kept: {} };

/**
 * The reader's own purchases and sales for the after-tax page, never a sample's: an account's as it was read, or this
 * device's with its prices looked up. The sums need the day where the reader is, so nothing is ready before the browser
 * has it. Null while anything is still being read.
 */
export function useAfterTaxBook(data: DashboardData): { read: AfterTaxBook | null; today: string | null; again: () => void } {
  const router = useRouter();
  const solo = data.mode === 'solo' ? true : data.mode === 'supabase' ? false : !isSupabaseConfigured();
  // As Portfolio decides it: what someone with no account holds is kept on this device.
  const onDevice = solo || data.generatedFrom !== 'supabase' || data.lookAround === true;
  const salesKept = data.mode === 'supabase' && !onDevice;
  const account = data.mode === 'supabase';
  const quotes = useSoloQuotes(data.signals, onDevice);
  const pricesReading = useSoloPricesReading();
  const [local, setLocal] = useState<LocalHolding[] | null>(null);
  const [today, setToday] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [other, setOther] = useState<{ sold: SoldShares | null; rates: DailyRates | null } | null>(null);

  useEffect(() => {
    const sync = () => setLocal(loadLocalHoldings());
    setToday(localDayIso(new Date(), deviceTimezone()));
    sync();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    return () => window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
  }, []);

  const holdings = useMemo(
    () => (onDevice ? buildLocalPortfolioHoldings(local ?? [], data.signals, quotes, { awaitSplits: true }) : data.portfolio),
    [onDevice, local, data.signals, data.portfolio, quotes],
  );
  const held = holdingsKey(holdings);

  useEffect(() => {
    if (local === null) return undefined;
    let live = true;
    setOther(null);
    const sales = async () => {
      const read = await readSold(salesKept);
      // This device's sales need their splits. The request carries tickers and nothing about what was paid or typed.
      const names = holdingsKey([...held.split(',').filter(Boolean), ...(read?.symbols ?? [])].map((symbol) => ({ symbol })));
      return read ? read.shares(salesKept || !names ? null : await requestHoldingActions(names, account)) : null;
    };
    void Promise.all([sales().catch(() => null), requestPortfolioFrame()]).then(([sold, market]) => {
      if (live) setOther({ sold, rates: market?.rates?.dates.length ? market.rates : null });
    });
    return () => {
      live = false;
    };
  }, [local, held, salesKept, account, tries]);

  const again = useCallback(() => {
    setTries((count) => count + 1);
    if (onDevice) readPricesAgain();
    else router.refresh();
  }, [onDevice, router]);

  const unpriced = holdings.length > 0 && holdings.every((holding) => !isPriced(holding)) && holdings.some((holding) => !holding.retired && !splitUnresolved(holding));
  // The device's price read writes an entry for every name it holds when it ends, priced or not.
  const waiting = onDevice && (local === null || local.some(({ symbol }) => !quotes[symbol]) || (pricesReading && unpriced));
  const read = useMemo<AfterTaxBook | null>(() => {
    if (!today || !other || waiting) return null;
    return {
      book: parcelsOf(holdings, other.sold ?? NO_SALES),
      holdings,
      rates: other.rates,
      today,
      salesUnread: other.sold === null,
      bookUnread: !onDevice && data.unavailable === true,
      pricesUnread: unpriced,
    };
  }, [today, other, waiting, holdings, onDevice, data.unavailable, unpriced]);
  return { read, today, again };
}
