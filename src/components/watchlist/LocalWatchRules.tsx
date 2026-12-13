'use client';

import { RuleTile } from '@/components/TapTip';
import { APPROACHING_RULE, nearPriceLevel } from '@/lib/watchlist-rule';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import {
  loadLocalWatchlist,
  removeLocalWatchItem,
  WATCHLIST_CHANGED_EVENT,
  WATCHLIST_EDIT_EVENT,
  type LocalWatchItem,
} from '@/lib/local-watchlist';
import { formatCurrency, formatSignedPercent, toneClass } from '@/lib/format';
import { NO_DAY_CHANGE } from '@/lib/day-change';
import { PriceAsOf } from '@/components/tickers/PriceAsOf';
import { TickerLogo } from '@/components/TickerLogo';
import { buildLocalWatchlistRows } from '@/lib/local-dashboard';
import { currencyForSymbol } from '@/lib/symbols';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { outsideScan, SOLO_NOT_SCORED_NOTE } from '@/lib/solo-not-scored';
import { readLevel } from '@/lib/level-splits';
import { useSplitHistory } from '@/lib/use-split-history';
import type { SignalRow } from '@/types/scanner';

/**
 * Solo/demo-mode watchlist visibility. The local-watchlist store existed but nothing on
 * the watchlist page ever read it back - items were saved and then invisible, which is
 * only half a fix. This renders the browser-local rules as their own honest panel rather
 * than faking rows in the trigger table: local items have no worker-computed trigger or
 * overlay state, and pretending otherwise would put made-up numbers next to real ones.
 * In live (Supabase) mode this renders nothing - the DB-backed table is the truth.
 */
const NO_SIGNALS: SignalRow[] = [];

export function LocalWatchRules({ showEmpty = false, signals = NO_SIGNALS }: { showEmpty?: boolean; signals?: SignalRow[] }) {
  const [items, setItems] = useState<LocalWatchItem[]>([]);
  // What each name costs now, from the same price read the rest of the page uses (V4-106).
  const prices = useSoloQuotes(NO_SIGNALS, !isSupabaseConfigured());

  useEffect(() => {
    if (isSupabaseConfigured()) return;
    const sync = () => setItems(loadLocalWatchlist());
    sync();
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    return () => window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
  }, []);

  const splitHistory = useSplitHistory(items.filter((item) => item.targetBuyPrice).map((item) => item.symbol));
  const levelNote = (item: LocalWatchItem) =>
    item.targetBuyPrice ? readLevel(item.symbol, item.targetBuyPrice, item.levelSetAt, splitHistory(item.symbol)).note : null;
  const names = new Map(signals.map((signal) => [signal.symbol, signal.companyName]));
  const edit = (item: LocalWatchItem) => {
    window.dispatchEvent(new CustomEvent(WATCHLIST_EDIT_EVENT, { detail: item }));
    document.getElementById('watch-rule')?.scrollIntoView({ block: 'nearest' });
  };

  if (items.length === 0 && !showEmpty) return null;

  return (
    <section className="terminal-panel rounded-panel p-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink">Your watch rules</h2>
        <span className="text-[9px] uppercase tracking-[0.12em] text-ink-3">on this device</span>
      </div>
      {items.length === 0 ? (
        <p className="mt-3 rounded-cell border border-line-strong bg-panel px-3 py-4 text-center text-xs text-ink-3">
          No tickers on this device yet. Add one with the watch rule form.
        </p>
      ) : (
      <ul className="mt-2 divide-y divide-line">
        {items.map((item) => {
          const quote = prices[item.symbol];
          const signal = signals.find((row) => row.symbol === item.symbol && row.close > 0 && !row.sample);
          const price = signal?.close ?? quote?.price;
          const dayChange = signal?.priceChange1d ?? quote?.changePercent;
          const stamp = signal?.lastUpdated ?? quote?.asOf;
          return (
          <li className="flex flex-wrap items-center gap-2 py-1.5" key={item.symbol}>
            <button type="button" onClick={() => edit(item)} aria-label={`Edit watch rule for ${item.symbol}`} className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-left">
              <TickerLogo symbol={item.symbol} size={18} />
              <span className="font-mono text-xs font-semibold text-ink">{item.symbol}</span>
              {names.get(item.symbol) && <span className="text-xs text-ink-3">{names.get(item.symbol)}</span>}
              {price != null && (
                <span data-row-price className="font-mono text-[11px] text-ink-2">{formatCurrency(price, quote?.currency ?? currencyForSymbol(item.symbol))} now</span>
              )}
              {price == null && <span className="text-xs text-ink-3">Price unavailable</span>}
              <span className={`font-mono text-[11px] ${dayChange == null ? 'text-ink-3' : toneClass(dayChange)}`}>
                {dayChange == null ? NO_DAY_CHANGE : `${formatSignedPercent(dayChange)} today`}
              </span>
              {price != null && (stamp || quote?.sessionDate ? <PriceAsOf stamp={stamp} symbol={item.symbol} sessionDate={quote?.sessionDate} source={quote?.source} priceDay={signal?.scoredOn === 'daily' ? signal.priceDay : null} priceFinal={signal?.priceFinal} /> : <span className="text-xs text-ink-3">Price time unavailable</span>)}
              {item.targetBuyPrice !== undefined && (
                <span className="font-mono text-[10px] text-accent">target {formatCurrency(item.targetBuyPrice, currencyForSymbol(item.symbol))}</span>
              )}
              {item.notes && <span className="truncate text-[10px] text-ink-3">{item.notes}</span>}
              {outsideScan(item.symbol) && <span className="text-xs text-ink-3">priced, not scored</span>}
              <span className="text-xs text-accent">Edit level</span>
            </button>
            <Link prefetch={false} href={`/tickers/${item.symbol}`} className="inline-flex min-h-11 items-center rounded-cell px-2 text-xs text-accent hover:underline" aria-label={`View ${item.symbol} name page`}>
              View name
            </Link>
            <button
              type="button"
              aria-label={`Stop watching ${item.symbol}`}
              onClick={() => removeLocalWatchItem(item.symbol)}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-cell p-1 text-ink-dim transition-colors hover:bg-negative/10 hover:text-negative sm:min-h-0 sm:min-w-0"
            >
              <X size={12} />
            </button>
            {levelNote(item) && <p className="w-full text-sm leading-5 text-accent">{levelNote(item)}</p>}
          </li>
          );
        })}
      </ul>
      )}
      {items.some((item) => outsideScan(item.symbol)) && <p className="mt-2 text-xs leading-relaxed text-ink-3">{SOLO_NOT_SCORED_NOTE}</p>}
      <p className="mt-2 text-[10px] leading-relaxed text-ink-dim">
        Stored in this browser only. Target proximity is computed from the latest
        available market snapshot; Solo does not send background trigger alerts.
      </p>
    </section>
  );
}

export function SoloWatchlistMetrics({ signals, simple = false }: { signals: SignalRow[]; simple?: boolean }) {
  const [items, setItems] = useState<LocalWatchItem[]>([]);
  const quotes = useSoloQuotes(signals);

  useEffect(() => {
    const sync = () => setItems(loadLocalWatchlist());
    sync();
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    return () => window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
  }, []);

  const splitHistory = useSplitHistory(items.filter((item) => item.targetBuyPrice).map((item) => item.symbol));
  const rows = buildLocalWatchlistRows(items, signals, quotes, splitHistory);
  if (simple) {
    return (
      <section className="grid grid-cols-2 gap-1.5" aria-label="Your watchlist in numbers">
        <RuleTile label="Watching" value={String(items.length)} tone="text-ink" rule="Names saved on this device." />
        <RuleTile label="Near your level" value={String(rows.filter(nearPriceLevel).length)} tone="text-accent" rule={APPROACHING_RULE} />
      </section>
    );
  }
  const approaching = rows.filter(
    (row) => row.triggerState === 'approaching',
  ).length;
  const triggered = rows.filter(
    (row) => row.triggerState === 'triggered',
  ).length;
  const withTargets = items.filter(
    (item) => typeof item.targetBuyPrice === 'number',
  ).length;

  const metrics = [
    ['Watching', String(items.length), 'text-ink'],
    ['With targets', String(withTargets), 'text-accent'],
    ['Approaching', String(approaching), 'text-accent'],
    ['Triggered', String(triggered), triggered ? 'text-positive' : 'text-ink-3'],
  ];

  return (
    <section className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
      {metrics.map(([label, value, tone]) => (
        <RuleTile key={label} label={label} value={value} tone={tone} rule={label === 'Approaching' ? APPROACHING_RULE : undefined} />
      ))}
    </section>
  );
}
