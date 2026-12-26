'use client';

import { DataLabel } from '@/components/phone/DataLabel';
import { Action, GroupLabel, HeadlineFigure, kitLabelClass, ListCard, Notice, PlainRow, SourceLine } from '@/components/ScreenKit';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { DashboardData, SignalRow } from '@/types/scanner';
import { TickerLogo } from '@/components/TickerLogo';
import { PortfolioDonut } from '@/components/charts/PortfolioDonut';
import { ChartsTabs } from '@/components/charts/ChartsTabs';
import { buildScoreBreakdown } from '@/lib/score-breakdown';
import { formatSharePrice, formatSignedPercent, toneClass } from '@/lib/format';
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
import { howItWorks } from '@/lib/how-it-works-links';
import { lastCloseWords, priceSources, sharedCloseDay } from '@/lib/price-as-of';
import { bookOf, uniqueNames } from '@/lib/portfolio-totals';
import { readBasis, sinceRead } from '@/components/tickers/ScanDeltaPanel';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';
import type { EconomyIndicator } from '@/lib/economy/types';
import type { ChartedRead } from '@/lib/world/charted';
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
        <span className="truncate font-mono text-xs font-semibold text-ink">{signal.symbol}</span>
        <span className={`ml-auto shrink-0 font-mono text-xs tabular-nums ${toneClass(signal.scoreDelta)}`}>
          {isKnown(signal.score) ? `${scoreText(signal.score)} ${changeText(signal.scoreDelta, signal.score)}` : NO_SCORE_YET}
        </span>
      </div>
      <p className="text-xs leading-snug text-ink-3">
        {scoreChangeWords(signal, solo)}
      </p>
      <div className="flex min-h-8 items-end gap-1" title={factors.map((f) => (f.value === null ? `${f.label} not available` : `${f.label} ${f.value}/${f.max}`)).join(' · ')}>
        {factors.map((f) => (
          <div key={f.key} className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
            <div className="flex h-5 w-full items-end overflow-hidden rounded-[2px] bg-line/60">
              <div
                className={`w-full ${f.pct >= 66 ? 'bg-positive' : f.pct >= 33 ? 'bg-accent' : 'bg-negative/70'}`}
                style={{ height: `${f.value === null ? 0 : Math.max(6, f.pct)}%` }}
              />
            </div>
            <span className="font-mono text-xs leading-none text-ink-dim">{f.label.charAt(0)}</span>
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
export function ChartsView({ data, economy, stored }: { data: DashboardData; economy?: EconomyIndicator[]; stored?: ChartedRead }) {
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
  const pnlTone = book.holdings.some((h) => h.splitCheck) || !Number.isFinite(book.pnl) || book.pnl === 0 ? 'flat' : book.pnl > 0 ? 'up' : 'down';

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
  // A share bought on several days is several rows and one holding.
  const heldCount = uniqueNames(activeData.portfolio).length;
  const watchedCount = soloMode
    ? localWatchlist.length
    : activeData.watchlist.length;

  // No holdings: one notice in place of two empty panels and a blank stretch below them.
  const noBook = activeData.portfolio.length === 0;
  const emptyBook = (
    <div className="space-y-[12px]" data-testid="charts-empty-book">
      <Notice
        headline="Your portfolio charts will appear here."
        lines={['Add a holding to see how your money is split across companies and sectors.', 'Each name also shows what its score is made of.']}
      />
      <Action quiet wide href="/holdings">Add your first holding</Action>
    </div>
  );
  // One close behind every price is named, as Portfolio's source line names it.
  const from = priceSources(activeData.portfolio.filter((h) => Number.isFinite(h.currentPrice)));
  const closeDay = sharedCloseDay(activeData.portfolio.filter((h) => Number.isFinite(h.currentPrice)).map((h) => ({ stamp: h.priceAsOf, symbol: h.symbol, sessionDate: h.priceSessionDate, priceDay: h.priceBarDay, priceFinal: h.priceFinal })));

  // With no holdings the page draws watched names' scores, so the close those count to is the day to name.
  const scoredDay = sharedCloseDay(watchSignals.map((s) => ({ symbol: s.symbol, stamp: s.lastUpdated, priceDay: s.scoredDay ?? s.priceDay, priceFinal: s.scoredDay ? true : s.priceFinal })));

  const portfolio = (
    <div className="space-y-[12px]">
      {noBook && emptyBook}
      {!noBook && (
        <>
          <section className="terminal-panel space-y-[16px] rounded-panel p-[16px]" aria-label="Your book">
            {data.mode === 'demo' && <DataLabel kind="example" phrase="A made-up book, to show what these charts draw" />}
            <HeadlineFigure
              label="Your book"
              value={formatSharePrice(book.value, book.currency)}
              lines={[Number.isFinite(book.pnl) ? { figure: `${formatSharePrice(book.pnl, book.currency)} (${formatSignedPercent(book.pnlPct)})`, tone: pnlTone, words: 'since you bought' } : { figure: book.noGain }]}
              note={`${heldCount} ${heldCount === 1 ? 'holding' : 'holdings'} · ${watchedCount} watched`}
            />
            {(book.note || book.gainNote || book.rateNote) && (
              <div className="space-y-1 text-xs text-accent">
                {book.note && <p>{book.note}</p>}
                {book.gainNote && <p>{book.gainNote}</p>}
                {book.rateNote && <p>{book.rateNote}</p>}
              </div>
            )}
            <div>
              <span className={`mb-[8px] block ${kitLabelClass}`}>Composition</span>
              <PortfolioDonut slices={donutSlices} />
            </div>
          </section>

          {sectors.length > 0 && (
            <>
              <GroupLabel>By sector</GroupLabel>
              <ListCard label="By sector">
                {sectors.map((s) => (
                  <PlainRow key={s.label} name={s.label} value={`${Math.round((s.value / sectorTotal) * 100)}%`} progress={s.value / sectorTotal} />
                ))}
              </ListCard>
            </>
          )}
        </>
      )}

      {[{ title: 'Holdings: what makes up each score', signals: holdingSignals }, { title: 'Watchlist: what makes up each score', signals: watchSignals }].map(({ title, signals }) => signals.length > 0 && (
        <section key={title} aria-label={title} className="space-y-[8px]">
          <GroupLabel>{title}</GroupLabel>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {signals.map((s) => (
              <FactorCard key={s.symbol} signal={s} solo={soloMode} />
            ))}
          </div>
        </section>
      ))}

      {/* Each card is a name's score. Said once for the tab, under the last of them. */}
      {[...holdingSignals, ...watchSignals].some((s) => isKnown(s.score)) && <ScoreLabel />}

      {/* The demo tour's book is marked as an example at its top. */}
      {data.mode !== 'demo' && (noBook
        ? watchSignals.length > 0 ? <SourceLine source={watchSignals.some((s) => s.sample) ? undefined : `Scores: Lyra, on Yahoo Finance prices${scoredDay ? ` to the ${scoredDay} close` : ''}`} /> : <SourceLine words="Nothing is drawn here until it is real data" />
        : <SourceLine words={closeDay ? `${lastCloseWords(closeDay, from)}. Gain is before tax.` : from ? `Gain is before tax, on prices from ${from}.` : 'Gain is before tax.'} href={howItWorks('watchlistPortfolio')} />)}
    </div>
  );

  // A failed read shows one red notice and nothing stale, with a way to try again.
  if (data.unavailable && data.mode === 'supabase') {
    return (
      <div className="space-y-[12px]">
        <Notice kind="trouble" headline="This page did not load." lines={['Nothing is shown rather than something out of date.']} />
        <Action quiet wide onClick={() => window.location.reload()}>Try again</Action>
        <SourceLine />
      </div>
    );
  }

  // An empty book should open on public context. The demo has a clearly marked
  // sample Markets board; live and Solo have live ABS/RBA figures via Economy.
  return <ChartsTabs portfolio={portfolio} signals={data.unavailable ? [] : data.signals} pageMode={data.mode} economy={economy} stored={stored} defaultTab={noBook ? (data.mode === 'demo' ? 'Markets' : 'Economy') : 'Portfolio'} />;
}
