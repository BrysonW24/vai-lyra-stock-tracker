'use client';

import { PriceAsOf } from '@/components/tickers/PriceAsOf';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye } from 'lucide-react';
import type { DashboardData, SignalRow, WatchlistRow } from '@/types/scanner';
import { formatCurrency, formatNumber, statusLabel } from '@/lib/format';
import { buildLocalWatchlistRows } from '@/lib/local-dashboard';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT, type LocalWatchItem } from '@/lib/local-watchlist';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { currencyForSymbol } from '@/lib/symbols';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { useSplitHistory } from '@/lib/use-split-history';
import { TickerLogo } from '@/components/TickerLogo';
import { DataLabel } from '@/components/phone/DataLabel';
import { EmptyState } from '@/components/phone/EmptyState';
import { ListRow } from '@/components/phone/ListRow';

/** How long a Solo price read may take before the list is shown with what it has. */
export const WATCH_PRICE_WAIT_MS = 8000;
/** The home shows this many; the watchlist page has the rest. */
const SHOWN = 5;

/** One watched name, with only what the page can vouch for. */
interface Watched {
  symbol: string;
  companyName: string;
  /** NaN when no price was read. */
  price: number;
  currency: string;
  /** Today's move in percent; null for a name Lyra reads a price for but does not score. */
  today: number | null;
  /** Lyra's score and status for the name; null when it is not scored (or the score is a sample). */
  scored: { status: SignalRow['status']; score: number } | null;
  /** The level the reader set, as checked for share splits; null when there is none. */
  level: { price: number; distancePct: number; check: 'done' | 'running' | 'failed' } | null;
  /** What the price is as of: the bar's day when Lyra has it, else the stamp or close date it was read with. */
  asOf: { stamp?: string | null; priceDay?: string | null; priceFinal?: boolean; sessionDate?: string; source?: string };
}

/**
 * The line under the name: Lyra's read as a status with the score behind it, then where the price
 * stands against the reader's own level. Facts only: it never says what to do.
 */
export function watchedLine(row: Watched): string {
  const read = row.scored ? `${statusLabel(row.scored.status)} - score ${formatNumber(row.scored.score, 0)}` : 'Not scored by Lyra, price only';
  if (!row.level) return read;
  const at = formatCurrency(row.level.price, row.currency);
  if (row.level.check === 'running') return `${read}. Checking your level of ${at} for share splits`;
  if (row.level.check === 'failed') return `${read}. Your level of ${at} could not be checked for a share split`;
  if (!Number.isFinite(row.level.distancePct)) return `${read}. Your level is ${at}`;
  if (row.level.distancePct <= 0) return `${read}. At or below your level of ${at}`;
  return `${read}. ${formatNumber(row.level.distancePct, 1)}% above your level of ${at}`;
}

/** `running` is true while the split history for the name is still being read. */
const levelOf = (row: WatchlistRow | undefined, running = false): Watched['level'] =>
  row && row.targetBuyZone !== null
    ? { price: row.targetBuyZone, distancePct: row.distanceToTarget, check: running ? 'running' : row.levelUnchecked ? 'failed' : 'done' }
    : null;

/**
 * "Names you watch" on Simple home (audit V5-027: a newcomer's two names were nowhere on the page
 * they landed on). One line each: the price, today's move, Lyra's read and the distance to the
 * reader's own level. No chart.
 *
 * Solo keeps the watchlist in this browser, so this is a client component. Nothing is stated before
 * it is known (phone standard 3a): a skeleton until this device's list has been read, and in Solo
 * until the first price read has ended or eight seconds have passed.
 */
export function SimpleWatching({ data }: { data: DashboardData }) {
  const soloMode = data.mode === 'solo' ? true : data.mode === 'supabase' ? false : !isSupabaseConfigured();
  /** This device's watchlist; null until it has been read. */
  const [items, setItems] = useState<LocalWatchItem[] | null>(null);
  const [waitedLongEnough, setWaitedLongEnough] = useState(false);
  const quotes = useSoloQuotes(data.signals, soloMode);
  const splitHistory = useSplitHistory(soloMode ? (items ?? []).filter((item) => item.targetBuyPrice).map((item) => item.symbol) : []);

  useEffect(() => {
    if (!soloMode) return;
    const sync = () => setItems(loadLocalWatchlist());
    sync();
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    const timer = window.setTimeout(() => setWaitedLongEnough(true), WATCH_PRICE_WAIT_MS);
    return () => {
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
      window.clearTimeout(timer);
    };
  }, [soloMode]);

  const signals = useMemo(() => new Map(data.signals.map((signal) => [signal.symbol, signal])), [data.signals]);
  /** A signal the page can speak for: a real close, not an authored sample. */
  const live = useCallback(
    (symbol: string) => {
      const signal = signals.get(symbol);
      return signal && signal.close > 0 && !signal.sample ? signal : undefined;
    },
    [signals],
  );

  const rows = useMemo<Watched[]>(() => {
    if (!soloMode) {
      return data.watchlist.map((row) => {
        const signal = live(row.symbol);
        return {
          symbol: row.symbol,
          companyName: row.companyName,
          price: row.currentPrice,
          currency: currencyForSymbol(row.symbol),
          today: signal ? signal.priceChange1d : null,
          scored: row.scanned === false ? null : { status: row.signalStatus, score: row.signalScore },
          level: levelOf(row),
          asOf: { stamp: row.priceAsOf, priceDay: row.priceBarDay, priceFinal: row.priceFinal, sessionDate: row.priceSessionDate, source: row.priceSource },
        };
      });
    }
    const withLevel = new Map(buildLocalWatchlistRows(items ?? [], data.signals, quotes, splitHistory).map((row) => [row.symbol, row]));
    return (items ?? []).map((item) => {
      const signal = live(item.symbol);
      const quote = quotes[item.symbol];
      return {
        symbol: item.symbol,
        companyName: signal?.companyName ?? item.symbol,
        price: signal ? signal.close : (quote?.price ?? Number.NaN),
        currency: currencyForSymbol(item.symbol, signal ? null : quote?.currency),
        today: signal ? signal.priceChange1d : null,
        scored: signal ? { status: signal.status, score: signal.score } : null,
        level: levelOf(withLevel.get(item.symbol), splitHistory(item.symbol) === undefined),
        asOf: signal
          ? { stamp: signal.lastUpdated, priceDay: signal.scoredOn === 'daily' ? signal.priceDay : null, priceFinal: signal.priceFinal }
          : { stamp: quote?.asOf, sessionDate: quote?.sessionDate, source: quote?.source },
      };
    });
  }, [soloMode, data.watchlist, data.signals, items, quotes, splitHistory, live]);

  const listRead = !soloMode || items !== null;
  const pricesPending = soloMode && !waitedLongEnough && (items ?? []).some((item) => !live(item.symbol) && !quotes[item.symbol]);

  if (!listRead || pricesPending) {
    return (
      <div aria-busy="true">
        <ul className="divide-y divide-line/70">
          <ListRow title="" loading />
          <ListRow title="" loading />
        </ul>
        <span className="sr-only">{listRead ? 'Reading prices' : 'Loading your watchlist'}</span>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={Eye}
        message="No names on your watchlist yet. Add one and Lyra shows where it stands each day."
        action={{ label: 'Add a name to watch', href: soloMode ? '/onboarding?beat=watchlist&only=1' : '/watchlist' }}
      />
    );
  }

  const shown = rows.slice(0, SHOWN);
  return (
    <div className="space-y-3">
      {data.mode === 'demo' && !soloMode && <DataLabel kind="sample" phrase="Example names, not yours" />}
      <ul className="-mx-3 divide-y divide-line/70">
        {shown.map((row) => (
          <ListRow
            key={row.symbol}
            href={`/tickers/${row.symbol}`}
            leading={<TickerLogo symbol={row.symbol} companyName={row.companyName} size={24} />}
            title={
              <>
                <span className="font-mono font-semibold">{row.symbol}</span>
                {row.companyName !== row.symbol && <span className="text-sm text-ink-2"> {row.companyName}</span>}
              </>
            }
            supportWraps
            support={
              <>
                {watchedLine(row)}
                {Number.isFinite(row.price) && <PriceAsOf {...row.asOf} symbol={row.symbol} className="block" />}
              </>
            }
            figures={[
              { figure: { kind: 'currency', value: row.price, currency: row.currency }, missing: 'No price just now', label: 'Price' },
              { figure: { kind: 'percent', value: row.today }, missing: 'No move read', label: 'Today' },
            ]}
          />
        ))}
      </ul>
      {rows.length > shown.length && <p className="text-sm text-ink-2">+{rows.length - shown.length} more on your watchlist</p>}
    </div>
  );
}
