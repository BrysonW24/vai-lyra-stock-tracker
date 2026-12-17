'use client';

import { DataLabel } from '@/components/phone/DataLabel';
import { Action, Notice } from '@/components/ScreenKit';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { DashboardData, SignalRow } from '@/types/scanner';
import { TickerLogo } from '@/components/TickerLogo';
import { PortfolioDonut } from '@/components/charts/PortfolioDonut';
import { ChartsTabs } from '@/components/charts/ChartsTabs';
import { buildScoreBreakdown } from '@/lib/score-breakdown';
import { formatCurrency, formatSignedPercent, toneClass } from '@/lib/format';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import {
  loadLocalHoldings,
  PORTFOLIO_CHANGED_EVENT,
} from '@/lib/local-portfolio';
import {
  loadLocalWatchlist,
  WATCHLIST_CHANGED_EVENT,
  type LocalWatchItem,
} from '@/lib/local-watchlist';
import {
  buildLocalPortfolioHoldings,
  buildLocalWatchlistRows,
} from '@/lib/local-dashboard';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { useSplitHistory } from '@/lib/use-split-history';
import { bookOf } from '@/lib/portfolio-totals';
import { readBasis, sinceRead } from '@/components/tickers/ScanDeltaPanel';
import type { EconomyIndicator } from '@/lib/economy/types';
import { changeText, FIRST_SCAN, isKnown, NO_SCORE_YET, scoreText } from '@/lib/score-words';

/**
 * Real factor card - replaces the fabricated 7-point score sparkline (2026-08-11 audit).
 * The five mini bars ARE the score: each factor's server-computed points as a share of its
 * max (R=RSI, M=MACD, P=price location, T=trend, V=volume), plus the real change in score
 * between two reads. Which two (the previous trading day, or the last scan for a row that kept
 * the stored hourly scan) is printed in words under the figure, where a phone reader sees it.
 * Nothing here is interpolated or invented.
 */
export function scoreChangeWords(signal: SignalRow, solo: boolean): string {
  if (readBasis(signal, solo) === 'sample') return 'sample figures';
  if (!isKnown(signal.score)) return NO_SCORE_YET;
  if (!isKnown(signal.scoreDelta)) return FIRST_SCAN;
  const since = sinceRead(signal, solo);
  if (signal.scoreDelta === 0) return `unchanged ${since}`;
  return `${signal.scoreDelta > 0 ? 'up' : 'down'} ${Math.abs(signal.scoreDelta)} ${since}`;
}

export function FactorCard({ signal, solo }: { signal: SignalRow; solo: boolean }) {
  const factors = buildScoreBreakdown(signal.scoreBreakdown);
  return (
    <Link
      prefetch={false}
      href={`/tickers/${signal.symbol}`}
      className="flex min-w-0 flex-col gap-1.5 rounded-cell border border-line bg-panel p-2 transition hover:border-line-hair"
    >
      <div className="flex items-center gap-1.5">
        <TickerLogo symbol={signal.symbol} companyName={signal.companyName} size={14} />
        <span className="truncate font-mono text-[11px] font-semibold text-ink">{signal.symbol}</span>
        <span className={`ml-auto shrink-0 font-mono text-[10px] tabular-nums ${toneClass(signal.scoreDelta)}`}>
          {isKnown(signal.score) ? `${scoreText(signal.score)} ${changeText(signal.scoreDelta, signal.score)}` : NO_SCORE_YET}
        </span>
      </div>
      <p className="text-[12px] leading-snug text-ink-3">
        {scoreChangeWords(signal, solo)}
      </p>
      <div className="flex h-7 items-end gap-1" title={factors.map((f) => (f.value === null ? `${f.label} not available` : `${f.label} ${f.value}/${f.max}`)).join(' · ')}>
        {factors.map((f) => (
          <div key={f.key} className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
            <div className="flex h-5 w-full items-end overflow-hidden rounded-[2px] bg-line/60">
              <div
                className={`w-full ${f.pct >= 66 ? 'bg-positive' : f.pct >= 33 ? 'bg-accent' : 'bg-negative/70'}`}
                style={{ height: `${f.value === null ? 0 : Math.max(6, f.pct)}%` }}
              />
            </div>
            <span className="font-mono text-[8px] leading-none text-ink-dim">{f.label.charAt(0)}</span>
          </div>
        ))}
      </div>
    </Link>
  );
}

/**
 * Charts hub - a dedicated, RBA-chart-pack-style visual space. The Portfolio tab condenses
 * everything you own + watch (composition donut, sector exposure, score factor walls);
 * the Economy / Markets / Commodities tabs give the macro backdrop. This component builds
 * the Portfolio tab from real data and hands the rest to ChartsTabs. Research only.
 */
export function ChartsView({ data, economy }: { data: DashboardData; economy?: EconomyIndicator[] }) {
  const soloMode = !isSupabaseConfigured();
  const [personalData, setPersonalData] = useState(data);
  const [localWatchlist, setLocalWatchlist] = useState<LocalWatchItem[]>([]);

  const quotes = useSoloQuotes(data.signals, soloMode);
  const splitHistory = useSplitHistory(localWatchlist.filter((item) => item.targetBuyPrice).map((item) => item.symbol));

  useEffect(() => {
    if (!soloMode) return;
    const refresh = () => {
      const localWatchItems = loadLocalWatchlist();
      setLocalWatchlist(localWatchItems);
      setPersonalData({
        ...data,
        portfolio: buildLocalPortfolioHoldings(
          loadLocalHoldings(),
          data.signals,
          quotes,
          { awaitSplits: true },
        ),
        watchlist: buildLocalWatchlistRows(
          localWatchItems,
          data.signals,
          quotes,
          splitHistory,
        ),
      });
    };
    refresh();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, refresh);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, refresh);
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, refresh);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, refresh);
    };
  }, [data, soloMode, quotes, splitHistory]);

  const activeData = soloMode ? personalData : data;
  const sigBySymbol = useMemo(
    () => new Map(activeData.signals.map((s) => [s.symbol, s])),
    [activeData.signals],
  );

  // TRUE book return from cost basis, one currency, priced holdings only (see bookTotals).
  const book = bookOf(activeData);
  const pnlTone = book.holdings.some((h) => h.splitCheck) || !Number.isFinite(book.pnl) ? 'text-ink-3' : book.pnl >= 0 ? 'text-positive' : 'text-negative';

  // Shares of the whole total: every holding in it, in the book's currency, so a book in two currencies
  // never reads "NVDA 100%" with a second holding beside it (audit V5-055).
  const donutSlices = book.valued.map(({ holding, value }) => ({ label: holding.symbol, value }));

  const sectorOf = new Map(activeData.tickers.map((t) => [t.symbol, t.sector]));
  const sectorTotals = new Map<string, number>();
  for (const { holding: h, value } of book.valued) {
    const sector = sectorOf.get(h.symbol) ?? 'Other';
    sectorTotals.set(sector, (sectorTotals.get(sector) ?? 0) + value);
  }
  const sectors = [...sectorTotals.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  const sectorTotal = sectors.reduce((sum, s) => sum + s.value, 0) || 1;

  const holdingSignals = activeData.portfolio.map((h) => sigBySymbol.get(h.symbol)).filter((s): s is SignalRow => Boolean(s));
  const watchSignals = (soloMode ? localWatchlist : activeData.watchlist)
    .map((w) => sigBySymbol.get(w.symbol))
    .filter((s): s is SignalRow => Boolean(s));
  const watchedCount = soloMode
    ? localWatchlist.length
    : activeData.watchlist.length;

  // No holdings: one honest card in place of two empty panels and a blank stretch below them.
  const noBook = activeData.portfolio.length === 0;
  const emptyBook = (
    <section className="terminal-panel space-y-2 rounded-panel p-4" data-testid="charts-empty-book">
      <h2 className="text-sm font-semibold text-ink-title">Your portfolio charts will appear here</h2>
      <p className="text-sm text-ink-2">
        Once you add a holding, this tab shows how your money is split across companies and sectors, and the score factors behind each name.
      </p>
      <Link href="/holdings" className="inline-flex min-h-11 items-center rounded-cell border border-line-strong bg-panel px-3 text-sm font-semibold text-accent">
        Add your first holding
      </Link>
    </section>
  );

  const portfolio = noBook && watchSignals.length === 0 ? emptyBook : (
    <div className="space-y-3">
      {noBook && emptyBook}
      {!noBook && <section className="terminal-panel space-y-3 rounded-panel p-3">
        {data.mode === 'demo' && <DataLabel kind="example" phrase="A made-up book, to show what these charts draw" />}
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-3">Your picture</p>
          <p className="font-mono text-[11px] text-ink-3">
            Book <span className="text-ink">{formatCurrency(book.value, book.currency)}</span> ·{' '}
            <span className={pnlTone}>{Number.isFinite(book.pnl) ? `${formatCurrency(book.pnl, book.currency)} ${formatSignedPercent(book.pnlPct)}` : book.noGain}</span> · {activeData.portfolio.length} holdings · {watchedCount} watched
            {book.note && <span className="block text-accent">{book.note}</span>}
            {book.gainNote && <span className="block text-accent">{book.gainNote}</span>}
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-3">Composition</p>
            <PortfolioDonut slices={donutSlices} />
          </div>
          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-3">Sector exposure</p>
            {sectors.length > 0 ? (
              <div className="space-y-1.5">
                {sectors.map((s) => (
                  <div key={s.label}>
                    <div className="flex justify-between font-mono text-[10px]">
                      <span className="truncate text-ink-2">{s.label}</span>
                      <span className="text-ink-3">{Math.round((s.value / sectorTotal) * 100)}%</span>
                    </div>
                    <div className="mt-0.5 h-1.5 overflow-hidden rounded-sm bg-line">
                      <div className="h-full rounded-sm bg-gradient-to-r from-blue-deep to-positive" style={{ width: `${(s.value / sectorTotal) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-ink-3">Add holdings to see your sector mix.</p>
            )}
          </div>
        </div>
      </section>}

      {holdingSignals.length > 0 && (
        <section className="terminal-panel rounded-panel p-3">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-3">Holdings - score factors</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {holdingSignals.map((s) => (
              <FactorCard key={s.symbol} signal={s} solo={soloMode} />
            ))}
          </div>
        </section>
      )}

      {watchSignals.length > 0 && (
        <section className="terminal-panel rounded-panel p-3">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-3">Watchlist - score factors</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {watchSignals.map((s) => (
              <FactorCard key={s.symbol} signal={s} solo={soloMode} />
            ))}
          </div>
        </section>
      )}
    </div>
  );

  // A failed read shows one red notice and nothing stale, with a way to try again.
  if (data.unavailable && data.mode === 'supabase') {
    return (
      <div className="space-y-3">
        <Notice kind="trouble" headline="This page did not load." lines={['Nothing is shown rather than something out of date.']} />
        <Action quiet wide onClick={() => window.location.reload()}>Try again</Action>
      </div>
    );
  }

  // An empty book should open on public context. The demo has a clearly marked
  // sample Markets board; live and Solo have live ABS/RBA figures via Economy.
  return <ChartsTabs portfolio={portfolio} signals={data.unavailable ? [] : data.signals} pageMode={data.mode} economy={economy} defaultTab={noBook ? (data.mode === 'demo' ? 'Markets' : 'Economy') : 'Portfolio'} />;
}
