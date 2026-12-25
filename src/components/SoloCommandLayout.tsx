'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  CommandLayout,
  type CommandSectionNode,
  type AskedWidget,
} from '@/components/CommandLayout';
import { DailyBriefCard } from '@/components/DailyBriefCard';
import { MarketStoryCard } from '@/components/market-story/MarketStoryCard';
import { CurrencyNotSet } from '@/components/CurrencyNotSet';
import { SimpleGoal } from '@/components/simple/SimpleGoal';
import { SimpleHoldings } from '@/components/simple/SimpleHoldings';
import { SimpleScores } from '@/components/simple/SimpleScores';
import { SimpleCheckNext } from '@/components/simple/SimpleCheckNext';
import { NextForYou } from '@/components/simple/NextForYou';
import { SimpleNearLevels } from '@/components/simple/SimpleNearLevels';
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
import { bookTotals, currencyNotSetLines, isPriced } from '@/lib/portfolio-totals';
import { soloCurrency } from '@/lib/solo-currency';
import {
  loadOnboardingSummary,
  ONBOARDING_SUMMARY_CHANGED_EVENT,
  type OnboardingSummary,
} from '@/lib/onboarding-summary';
import { computeGoalProgress } from '@/lib/goal';
import type { CalendarEvent } from '@/lib/calendar';
import { computePortfolioActions } from '@/lib/portfolio-actions';
import type { MarketContextSnapshot } from '@/lib/market-context';
import type {
  DashboardData,
  PortfolioHolding,
} from '@/types/scanner';

interface Props {
  sourceData: DashboardData;
  market: MarketContextSnapshot;
  sections: CommandSectionNode[];
  leading?: ReactNode;
  afterHeader?: ReactNode;
  afterBook?: ReactNode;
  /** The calendar's dates, or null when it was not read. */
  reportDates?: CalendarEvent[] | null;
  /** The calendar was asked for and did not answer, which is not the same as an install that keeps none. */
  calendarUnavailable?: boolean;
  /** What this device put away on Next for you, as the page's first draw read it. */
  nextAway?: string[];
  /** A widget a link asked for: see CommandLayout. */
  asked?: AskedWidget;
  /** Start in two columns: see CommandLayout. */
  startWide?: boolean;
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
  afterBook,
  reportDates = null,
  calendarUnavailable = false,
  nextAway = [],
  asked,
  startWide,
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
  const baseCurrency = bookRead ? soloCurrency(summary) : (capital?.baseCurrency ?? null);
  const hasCash = (capital?.cashAvailable ?? 0) > 0;
  const currencyNotice = !baseCurrency && <CurrencyNotSet holdings={holdings} hasCash={hasCash} />;
  const book = bookTotals(holdings, baseCurrency, cashAvailable, sourceData.fx ?? null);
  const inBase = book.currency === baseCurrency;
  const equity = book.value + cashAvailable;
  const goal = computeGoalProgress({
    equity,
    investedBasis: book.cost,
    uncostedValue: book.uncostedValue,
    noReturn: book.noGain,
    returnDoubted: book.doubted,
    // This card writes its figures in whole dollars, so its sentences do.
    wholeMoney: true,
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
  const allWatchItems = localWatchlist.map((item) => {
    const row = watchRows.find((candidate) => candidate.symbol === item.symbol);
    return row ?? { symbol: item.symbol };
  });

  // "Today" for Next for you: the clock when this layout mounted (the page is reloaded to move on a day), never read during render.
  const [nowIso] = useState(() => new Date().toISOString());
  const needsReading = !bookRead || (pricesReading && holdings.some((holding) => !isPriced(holding) && !holding.retired));

  const needsYou = (
    <NextForYou
      key="solo-needs"
      place="solo"
      reader="device"
      away={nextAway}
      events={reportDates ?? []}
      calendarSource={reportDates ? 'live' : 'sample'}
      calendarUnavailable={calendarUnavailable}
      mode="solo"
      reading={needsReading}
      holdings={holdings}
      watchlist={watchRows}
      watchedSymbols={localWatchlist.map((item) => item.symbol)}
      signals={sourceData.signals}
      fx={sourceData.fx}
      baseCurrency={baseCurrency}
      riskComfort={summary?.riskComfort ?? null}
      maxPositionPct={capital?.maxPositionSizePct ?? null}
      nowIso={nowIso}
    />
  );
  const saysCurrency = bookRead && !baseCurrency && currencyNotSetLines(holdings, hasCash).length > 0;

  const replacements = new Map<string, ReactNode>([
    // The box is only there with the notice in it: round nothing it is still a box, and Home then keeps half a row for it.
    ['needs-you', saysCurrency ? <div key="solo-needs" className="space-y-3">{currencyNotice}{needsYou}</div> : needsYou],
    [
      'goal-cockpit',
      !bookRead || (pricesReading && holdings.some((holding) => !isPriced(holding) && !holding.retired)) ? (
        <section key="solo-goal" data-capital-placeholder aria-busy="true" aria-label="Your capital" className="terminal-panel rounded-panel px-3 py-3">
          <span data-skeleton className={`block h-4 w-24 ${SKELETON}`} />
          <span data-skeleton className={`mt-2 block h-7 w-40 ${SKELETON}`} />
          <span className="sr-only">Reading your book</span>
        </section>
      ) : <div key="solo-goal" className="space-y-3">{currencyNotice}<SimpleGoal
        goal={goal}
        actions={portfolioActions}
        currency={book.currency}
        bookValue={book.value}
        cash={cashAvailable}
        totalsNote={[book.note, book.gainNote].filter(Boolean).join('. ') || null}
        noTarget="solo"
        isEmptyState={holdings.length === 0 && cashAvailable <= 0}
        noHoldings={holdings.length === 0}
        accountCurrency={baseCurrency}
        editing={Boolean(asked)}
      /></div>,
    ],
    ['scores', <SimpleScores key="solo-scores" data={personalData} />],
    [
      'daily-brief',
      <DailyBriefCard key="solo-brief" data={personalData} market={market} events={reportDates} quotes={quotes} reading={needsReading} />,
    ],
    ['market-story', <MarketStoryCard key="solo-story" />],
    [
      'next-best',
      <SimpleCheckNext
        key="solo-next"
        signals={sourceData.signals}
        portfolio={holdings}
        watchlist={allWatchItems}
        tickers={sourceData.tickers}
        events={reportDates}
      />,
    ],
    [
      'holdings',
      <SimpleHoldings
        key="solo-holdings"
        holdings={holdings}
        bookCurrency={book.currency}
        signals={sourceData.signals}
        tickers={sourceData.tickers}
        intel={null}
        pageMode="solo"
      />,
    ],
    [
      'watchlist',
      <SimpleNearLevels key="solo-watchlist" rows={watchRows} />,
    ],
  ]);

  const personalisedSections = sections.map((section) => ({
    ...section,
    node: replacements.get(section.id) ?? section.node,
  }));

  return (
    <CommandLayout sections={personalisedSections} leading={leading} afterHeader={afterHeader} afterBook={afterBook} asked={asked} startWide={startWide} />
  );
}
