'use client';

import { AsOfMark } from '@/components/tickers/AsOfMark';
import { TapTip } from '@/components/TapTip';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { PriceAsOf } from '@/components/tickers/PriceAsOf';
import { StatusBadge } from '@/components/StatusBadge';
import { TickerLogo } from '@/components/TickerLogo';
import { formatCurrency, formatNumber, formatPercent, formatSignedNumber, formatSignedPercent, toneClass } from '@/lib/format';
import { NO_DAY_CHANGE } from '@/lib/day-change';
import { buildLocalWatchlistRows } from '@/lib/local-dashboard';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT, type LocalWatchItem } from '@/lib/local-watchlist';
import { currencyForSymbol } from '@/lib/symbols';
import { watchRuleReason } from '@/lib/watch-rule-reason';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { SOLO_NOT_SCORED_NOTE } from '@/lib/solo-not-scored';
import { useSplitHistory } from '@/lib/use-split-history';
import type { SignalRow, WatchlistRow } from '@/types/scanner';
import { SCORE_BANDS_SENTENCE } from '@/lib/score-bands';

interface Props {
  /** Account rows from the server; ignored in Solo, where the rules live in this browser. */
  rows: WatchlistRow[];
  signals: SignalRow[];
  soloMode: boolean;
}

/** The server's rows, or Solo's rules from this device with the same gates applied. */
function useTriggerRows({ rows, signals, soloMode }: Props): WatchlistRow[] {
  const [items, setItems] = useState<LocalWatchItem[]>([]);
  const quotes = useSoloQuotes(signals, soloMode);
  const splitHistory = useSplitHistory(items.filter((item) => item.targetBuyPrice).map((item) => item.symbol));

  useEffect(() => {
    if (!soloMode) return;
    const sync = () => setItems(loadLocalWatchlist());
    sync();
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    return () => window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
  }, [soloMode]);

  return soloMode ? buildLocalWatchlistRows(items, signals, quotes, splitHistory) : rows;
}

const triggerWord = (item: WatchlistRow) => (item.levelUnchecked ? 'not checked' : item.triggerState.replaceAll('_', ' '));

export function WatchTriggers(props: Props) {
  const watchlist = useTriggerRows(props);

  if (props.soloMode && watchlist.length === 0) {
    return (
      <p className="px-3 py-6 text-center text-xs text-ink-3">
        No names with a target price yet. Add one with the watch rule form to see its trigger here.
      </p>
    );
  }

  return (
    <>
      {props.soloMode && watchlist.some((item) => item.scanned === false) && (
        <p className="border-b border-line px-3 py-2 font-mono text-xs text-ink-3">{SOLO_NOT_SCORED_NOTE}</p>
      )}
      <div className="hidden overflow-x-auto md:block">
        <table className="min-w-[1120px] text-left text-xs">
          <thead className="bg-chrome font-mono uppercase text-ink-3">
            <tr>
              <th className="px-3 py-2">Ticker</th>
              <th className="px-3 py-2">Company</th>
              <th className="px-3 py-2">Category</th>
              <th className="px-3 py-2" title="The price, or failing that the setup score, you asked to be told about">Your level</th>
              <th className="px-3 py-2">Current</th>
              <th className="px-3 py-2">Day</th>
              <th className="px-3 py-2">Distance</th>
              <th className="px-3 py-2">
                <TapTip label="Setup" overlay>
                  Setup score 0-100 (RSI reset + improving MACD histogram + price near the 60-bar low + trend + volume). {SCORE_BANDS_SENTENCE} A high score = a beaten-down name showing an early turn, not buying strength.
                </TapTip>
              </th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2" title="Whether your level has been reached">Alert</th>
              <th className="px-3 py-2" title="Relative strength index, 0-100: under 30 is oversold, over 70 overbought">RSI (0-100)</th>
              <th className="px-3 py-2" title="The MACD histogram: above 0 the short-term trend is rising, below 0 falling">MACD trend</th>
              <th className="px-3 py-2" title="Volume against its usual level: 1.0x is a normal day">Volume vs normal, x</th>
              <th className="px-3 py-2">Note</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {watchlist.map((item) => (
              <tr className="font-mono text-ink-title hover:bg-line/30" key={item.symbol}>
                <td className="px-3 py-2 font-semibold text-ink">
                  <Link prefetch={false} href={`/tickers/${item.symbol}`} className="inline-flex items-center gap-1.5">
                    <TickerLogo symbol={item.symbol} companyName={item.companyName} size={16} />
                    {item.symbol} <ArrowUpRight size={11} />
                  </Link>
                </td>
                <td className="px-3 py-2">{item.companyName}</td>
                <td className="px-3 py-2">{item.category}</td>
                <td className="px-3 py-2">
                  {item.targetBuyZone === null
                    ? `score ≥${item.targetSignalScore}`
                    : formatCurrency(item.targetBuyZone, currencyForSymbol(item.symbol))}
                  {item.levelNote && <p className="mt-1 w-64 whitespace-normal font-sans text-[11px] leading-4 text-accent">{item.levelNote}</p>}
                </td>
                <td className="px-3 py-2">
                  {formatCurrency(item.currentPrice, currencyForSymbol(item.symbol))}
                  {Number.isFinite(item.currentPrice) && <PriceAsOf stamp={item.priceAsOf} symbol={item.symbol} className="block" />}
                </td>
                <td className="px-3 py-2">{item.dayChangePct == null ? <span className="font-sans text-ink-3">{NO_DAY_CHANGE}</span> : <span className={toneClass(item.dayChangePct)}>{formatSignedPercent(item.dayChangePct)}</span>}</td>
                <td className="px-3 py-2">{formatPercent(item.distanceToTarget)}</td>
                <td className="px-3 py-2">
                  {item.scanned === false ? '-' : <>{item.signalScore} <span className={toneClass(item.scoreDelta)}>{formatSignedNumber(item.scoreDelta, 0)}</span> <AsOfMark open={item.scoreOpen} scoredThrough={item.scoredThrough} className="block font-sans" /></>}
                </td>
                <td className="px-3 py-2">
                  {item.scanned === false ? <span className="text-ink-3">Not scored yet</span> : <StatusBadge status={item.signalStatus} />}
                </td>
                <td className="px-3 py-2 text-accent">{triggerWord(item)}</td>
                <td className="px-3 py-2">{formatNumber(item.rsi)}</td>
                <td className="px-3 py-2">{formatNumber(item.macdHistogram, 2)}</td>
                <td className="px-3 py-2">{formatNumber(item.volumeRatio, 2)}x</td>
                <td className="max-w-[260px] truncate px-3 py-2 text-ink-3">{item.notes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="divide-y divide-line md:hidden">
        {watchlist.map((item) => (
          <Link prefetch={false} href={`/tickers/${item.symbol}`} className="block px-3 py-3" key={item.symbol}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <TickerLogo symbol={item.symbol} companyName={item.companyName} size={22} />
                <div>
                  <p className="font-mono text-lg font-semibold">{item.symbol}</p>
                  <p className="font-mono text-xs text-ink-3">
                    {formatCurrency(item.currentPrice, currencyForSymbol(item.symbol))} | target{' '}
                    {item.targetBuyZone === null
                      ? `score ≥${item.targetSignalScore}`
                      : formatCurrency(item.targetBuyZone, currencyForSymbol(item.symbol))}
                  </p>
                  {Number.isFinite(item.currentPrice) && <PriceAsOf stamp={item.priceAsOf} symbol={item.symbol} />}
                </div>
              </div>
              <div className="text-right font-mono">
                <p className="text-[8px] uppercase tracking-[0.12em] text-ink-dim">Setup</p>
                <p>
                  {item.scanned === false ? '-' : <>{item.signalScore} <span className={toneClass(item.scoreDelta)}>{formatSignedNumber(item.scoreDelta, 0)}</span> <AsOfMark open={item.scoreOpen} scoredThrough={item.scoredThrough} className="block font-sans" /></>}
                </p>
                <p className="text-xs text-accent">{triggerWord(item)}</p>
              </div>
            </div>
            <p className="mt-2 font-mono text-xs text-ink-2">
              RSI {formatNumber(item.rsi)} | Hist {formatNumber(item.macdHistogram, 2)} | Vol {formatNumber(item.volumeRatio, 2)}x
              | {formatPercent(item.distanceToTarget)}
            </p>
            {item.levelNote && <p className="mt-1 text-sm leading-5 text-accent">{item.levelNote}</p>}
          </Link>
        ))}
      </div>
    </>
  );
}

/** xl-only: on mobile this re-listed the whole watchlist directly under the card list. */
export function TriggerExplanations(props: Props) {
  const watchlist = useTriggerRows(props);

  return (
    <section className="terminal-panel hidden rounded-panel p-3 xl:block">
      <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Trigger explanations</h2>
      <div className="mt-3 space-y-3">
        {watchlist.map((item) => (
          <div className="border-b border-line pb-3 last:border-b-0 last:pb-0" key={item.symbol}>
            <div className="flex justify-between font-mono text-xs">
              <span className="font-semibold text-ink">{item.symbol}</span>
              <span className="text-accent">{triggerWord(item)}</span>
            </div>
            {/* Your own rule first (price, then score); the engine's confirmation note is context after it. */}
            <p className="mt-1 text-xs leading-5 text-ink-2">{item.levelNote ?? watchRuleReason(item) ?? item.notes}</p>
            {!item.levelNote && item.explanation.missingConfirmation[0] && (
              <p className="mt-0.5 text-[11px] leading-4 text-ink-3">Also: {item.explanation.missingConfirmation[0]}</p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
