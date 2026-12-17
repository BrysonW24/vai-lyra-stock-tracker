'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Star } from 'lucide-react';
import {
  CommandLayout,
  type CommandSectionNode,
  type AskedWidget,
} from '@/components/CommandLayout';
import { DailyBriefCard } from '@/components/DailyBriefCard';
import { MarketStoryCard } from '@/components/market-story/MarketStoryCard';
import { ExecutiveStrip, type StripPanel } from '@/components/ExecutiveStrip';
import { CurrencyNotSet } from '@/components/CurrencyNotSet';
import { GoalCockpit } from '@/components/GoalCockpit';
import { HoldingsMomentumBoard } from '@/components/HoldingsMomentumBoard';
import { MetricStrip } from '@/components/MetricStrip';
import { NextBestActions } from '@/components/NextBestActions';
import { SignalTable } from '@/components/SignalTable';
import { WatchlistTriggerBoard } from '@/components/WatchlistTriggerBoard';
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
import { useSoloPricesReading } from '@/lib/solo-prices-reading';
import { SKELETON } from '@/components/phone/Figure';
import { bookTotals, currencyOf, isPriced, weightText, NO_COST, hasCost, gainTone, splitCaveat } from '@/lib/portfolio-totals';
import {
  loadOnboardingSummary,
  ONBOARDING_SUMMARY_CHANGED_EVENT,
  type OnboardingSummary,
} from '@/lib/onboarding-summary';
import { computeGoalProgress } from '@/lib/goal';
import { computePortfolioActions } from '@/lib/portfolio-actions';
import { computeOrientation } from '@/lib/orientation';
import {
  formatCurrency,
  } from '@/lib/format';
import type { MarketContextSnapshot } from '@/lib/market-context';
import { byScoreDesc, changeText, isKnown, NO_SCORE_YET } from '@/lib/score-words';
import type {
  DashboardData,
  PortfolioHolding,
  SignalRow,
} from '@/types/scanner';

interface Props {
  sourceData: DashboardData;
  market: MarketContextSnapshot;
  sections: CommandSectionNode[];
  leading?: ReactNode;
  afterHeader?: ReactNode;
  /** A widget a link asked for: see CommandLayout. */
  asked?: AskedWidget;
}

function buildStripPanels(
  data: DashboardData,
  localWatchlist: LocalWatchItem[],
): StripPanel[] {
  const signalBySymbol = new Map(
    data.signals.map((signal) => [signal.symbol, signal]),
  );
  const bookSignals =
    data.portfolio.length > 0
      ? data.portfolio
          .map((holding) => signalBySymbol.get(holding.symbol))
          .filter((signal): signal is SignalRow => Boolean(signal))
      : [...data.signals].sort(byScoreDesc).slice(0, 4);
  const watchedSignals = localWatchlist
    .map((item) => signalBySymbol.get(item.symbol))
    .filter((signal): signal is SignalRow => Boolean(signal));

  return [
    {
      label: data.portfolio.length > 0 ? 'Your book' : 'Top market signals',
      signals: bookSignals,
    },
    { label: 'Your watchlist', signals: watchedSignals },
  ];
}

function SoloWatchlistSection({
  rows,
  items,
}: {
  rows: DashboardData['watchlist'];
  items: LocalWatchItem[];
}) {
  const targetless = items.filter(
    (item) =>
      typeof item.targetBuyPrice !== 'number' || item.targetBuyPrice <= 0,
  );

  return (
    <div className="space-y-2">
      {rows.length > 0 && <WatchlistTriggerBoard rows={rows} />}
      {targetless.length > 0 && (
        <section className="terminal-panel overflow-hidden rounded-panel">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-3">
                Your watchlist
              </p>
              <p className="mt-0.5 text-[10px] text-ink-2">
                Tracked on this device. Add a target price to enable proximity
                triggers.
              </p>
            </div>
            <Link
              href="/watchlist"
              className="inline-flex items-center gap-1 rounded border border-line-strong bg-panel px-2 py-1 text-xs text-ink-2 transition hover:text-ink"
            >
              Edit <ArrowUpRight size={12} />
            </Link>
          </div>
          <div className="grid gap-px bg-line sm:grid-cols-2 xl:grid-cols-4">
            {targetless.map((item) => (
              <Link
                prefetch={false}
                key={item.symbol}
                href={`/tickers/${item.symbol}`}
                className="flex items-center gap-2 bg-panel-deep px-3 py-2.5 transition hover:bg-line/30"
              >
                <Star size={13} className="text-accent" />
                <span className="font-mono text-sm font-semibold text-ink">
                  {item.symbol}
                </span>
                <span className="ml-auto text-[10px] text-ink-3">
                  No target
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {items.length === 0 && (
        <section className="terminal-panel rounded-panel p-4 text-center">
          <p className="text-sm font-semibold text-ink-title">
            Your watchlist is empty
          </p>
          <p className="mt-1 text-xs text-ink-3">
            Add a ticker to track it on this device.
          </p>
          <Link
            href="/watchlist"
            className="mt-3 inline-flex items-center gap-1 rounded border border-line-strong bg-panel px-3 py-1.5 text-xs text-ink-2"
          >
            Open watchlist <ArrowUpRight size={12} />
          </Link>
        </section>
      )}
    </div>
  );
}

function SoloPortfolioExposure({
  holdings,
}: {
  holdings: PortfolioHolding[];
}) {
  return (
    <section className="terminal-panel overflow-hidden rounded-panel">
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-3">
            Your device-local holdings
          </p>
          <p className="mt-0.5 font-mono text-[10px] text-ink-2">
            Your quantities and cost basis, priced from the latest available scan
          </p>
        </div>
        <Link
          href="/portfolio"
          className="inline-flex items-center gap-1 rounded border border-line-strong bg-panel px-2 py-1 text-xs text-ink-2 transition hover:text-ink"
        >
          Portfolio <ArrowUpRight size={12} />
        </Link>
      </div>
      {holdings.length === 0 ? (
        <p className="px-3 py-6 text-center font-mono text-xs text-ink-3">
          No holdings on this device yet.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-px bg-line xl:grid-cols-4">
          {holdings.slice(0, 4).map((holding) => (
            <div className="bg-panel-deep p-2" key={holding.symbol}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-sm font-semibold text-ink">
                    {holding.symbol}
                  </p>
                  <p className="font-mono text-[10px] text-ink-3">
                    Weight {weightText(holding)}
                  </p>
                </div>
                <span className="rounded border border-line-strong bg-panel px-1.5 py-0.5 font-mono text-[10px] text-accent">
                  {holding.suggestedAction}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                <span className="text-ink-3">Value</span>
                <span className="text-right text-ink-title">
                  {formatCurrency(holding.marketValue, currencyOf(holding))}
                </span>
                <span className="text-ink-3">P/L</span>
                <span
                  className={`text-right ${gainTone(holding)}`}
                >
                  {hasCost(holding) ? `${formatCurrency(holding.unrealisedPnl, currencyOf(holding))}${splitCaveat(holding)}` : NO_COST}
                </span>
                <span className="text-ink-3">Signal</span>
                <span className="text-right text-ink-title">
                  {isKnown(holding.signalScore) ? `${holding.signalScore} ${changeText(holding.scoreDelta, holding.signalScore)}` : NO_SCORE_YET}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * Solo's personal data lives in the browser, while the market scan comes from the
 * server. This boundary merges those two planes and replaces every personal command
 * section before it renders, preventing sample holdings from being labelled as the
 * user's book.
 */
export function SoloCommandLayout({
  sourceData,
  market,
  sections,
  leading,
  afterHeader,
  asked,
}: Props) {
  const [holdings, setHoldings] = useState<PortfolioHolding[]>([]);
  // The book lives in this browser: until it has been read, and its first prices have been read,
  // the capital card shows a placeholder, never A$0.00 or a figure that is about to change (row 454, V4-128).
  const [bookRead, setBookRead] = useState(false);
  const pricesReading = useSoloPricesReading();
  const [localWatchlist, setLocalWatchlist] = useState<LocalWatchItem[]>([]);
  const [summary, setSummary] = useState<OnboardingSummary | null>(null);

  const quotes = useSoloQuotes(sourceData.signals);
  const splitHistory = useSplitHistory(localWatchlist.filter((item) => item.targetBuyPrice).map((item) => item.symbol));

  useEffect(() => {
    const syncPortfolio = () => {
      setHoldings(
        buildLocalPortfolioHoldings(loadLocalHoldings(), sourceData.signals, quotes, { awaitSplits: true }),
      );
      setBookRead(true);
    };
    const syncWatchlist = () => setLocalWatchlist(loadLocalWatchlist());
    const syncSummary = () => setSummary(loadOnboardingSummary());

    syncPortfolio();
    syncWatchlist();
    syncSummary();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, syncPortfolio);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, syncWatchlist);
    window.addEventListener(
      ONBOARDING_SUMMARY_CHANGED_EVENT,
      syncSummary,
    );
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, syncPortfolio);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, syncWatchlist);
      window.removeEventListener(
        ONBOARDING_SUMMARY_CHANGED_EVENT,
        syncSummary,
      );
    };
  }, [sourceData.signals, quotes]);

  const watchRows = useMemo(
    () => buildLocalWatchlistRows(localWatchlist, sourceData.signals, quotes, splitHistory),
    [localWatchlist, sourceData.signals, quotes, splitHistory],
  );
  const personalData = useMemo<DashboardData>(
    () => ({ ...sourceData, portfolio: holdings, watchlist: watchRows }),
    [holdings, sourceData, watchRows],
  );

  const capital = summary?.capital;
  const cashAvailable =
    typeof capital?.cashAvailable === 'number' && capital.baseCurrency ? capital.cashAvailable : 0;
  // One currency, priced holdings only; whatever that leaves out is said beside the total.
  // No saved currency means none: the notice says so and the cash is left out (never counted as US dollars).
  const baseCurrency = capital?.baseCurrency ?? null;
  const book = bookTotals(holdings, baseCurrency, cashAvailable, sourceData.fx ?? null);
  const inBase = book.currency === baseCurrency;
  const equity = book.value + cashAvailable;
  const goal = computeGoalProgress({
    equity,
    investedBasis: book.cost,
    uncostedValue: book.uncostedValue,
    noReturn: book.noGain,
    returnDoubted: book.doubted,
    currency: book.currency,
    cashAvailable,
    monthlyContribution: inBase ? (capital?.monthlyContribution ?? null) : null,
    targetAmount: null,
    primaryGoal: capital?.primaryOutcome ?? null,
  });
  const portfolioActions = computePortfolioActions({
    holdings,
    cashAvailable,
    equity,
    riskComfort: summary?.riskComfort ?? null,
    maxPositionPct: capital?.maxPositionSizePct ?? null,
    // Solo keeps no goal, so the goal panel has nothing to change: no goal-pace action here.
    goalBehind: false,
  });
  // Honesty rule (2026-08-11 audit): Solo holdings are the user's REAL positions, and
  // Solo has no live news feed - so the orientation gets an empty news flow (and the
  // cockpit hides the section) rather than orienting a real book on fabricated headlines.
  const orientation = computeOrientation({
    news: [],
    heldSymbols: holdings.map((holding) => holding.symbol),
    watchedSymbols: localWatchlist.map((item) => item.symbol),
  });
  const stripPanels = buildStripPanels(personalData, localWatchlist);
  const allWatchItems = localWatchlist.map((item) => {
    const row = watchRows.find((candidate) => candidate.symbol === item.symbol);
    return row ?? { symbol: item.symbol };
  });

  const replacements = new Map<string, ReactNode>([
    [
      'goal-cockpit',
      !bookRead || (pricesReading && holdings.some((holding) => !isPriced(holding) && !holding.retired)) ? (
        <section key="solo-goal" data-capital-placeholder aria-busy="true" aria-label="Your capital" className="terminal-panel rounded-panel px-3 py-3">
          <span data-skeleton className={`block h-4 w-24 ${SKELETON}`} />
          <span data-skeleton className={`mt-2 block h-7 w-40 ${SKELETON}`} />
          <span className="sr-only">Reading your book</span>
        </section>
      ) : <div key="solo-goal" className="space-y-3">{!baseCurrency && <CurrencyNotSet holdings={holdings} />}<GoalCockpit
        goal={goal}
        actions={portfolioActions}
        orientation={orientation}
        baseCurrency={book.currency}
        totalsNote={[book.note, book.gainNote].filter(Boolean).join('. ') || null}
        currentTarget={null}
        canSetTarget={false}
        noTarget="solo"
        isEmptyState={holdings.length === 0 && cashAvailable <= 0}
        noHoldings={holdings.length === 0}
        accountCurrency={capital?.baseCurrency ?? null}
      /></div>,
    ],
    ['runners', <ExecutiveStrip key="solo-runners" panels={stripPanels} />],
    [
      'metrics',
      <MetricStrip key="solo-metrics" data={personalData} soloMode />,
    ],
    [
      'daily-brief',
      <DailyBriefCard key="solo-brief" data={personalData} market={market} />,
    ],
    ['market-story', <MarketStoryCard key="solo-story" />],
    [
      'next-best',
      <NextBestActions
        key="solo-next"
        signals={sourceData.signals}
        portfolio={holdings}
        watchlist={allWatchItems}
      />,
    ],
    [
      'charts',
      <HoldingsMomentumBoard
        key="solo-charts"
        holdings={holdings}
        signals={sourceData.signals}
        tickers={sourceData.tickers}
        intel={null}
        pageMode="solo"
      />,
    ],
    [
      'watchlist',
      <SoloWatchlistSection
        key="solo-watchlist"
        rows={watchRows}
        items={localWatchlist}
      />,
    ],
    [
      'portfolio-exposure',
      <SoloPortfolioExposure key="solo-portfolio" holdings={holdings} />,
    ],
    [
      'compact-feed',
      <SignalTable
        key="solo-compact"
        signals={sourceData.signals.slice(0, 5)}
        compact
        portfolioSymbols={holdings.map((holding) => holding.symbol)}
        watchlistSymbols={localWatchlist.map((item) => item.symbol)}
        title="Compact ticker feed"
      />,
    ],
  ]);

  const personalisedSections = sections.map((section) => ({
    ...section,
    node: replacements.get(section.id) ?? section.node,
  }));

  return (
    <CommandLayout sections={personalisedSections} leading={leading} afterHeader={afterHeader} asked={asked} />
  );
}
