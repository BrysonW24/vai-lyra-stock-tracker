'use client';

import { useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { HomeDate } from '@/components/HomeDate';
import { comeAlong, TourBookSwitch, useTourBook } from '@/components/portfolio/TourBookSwitch';
import { NextForYou } from '@/components/simple/NextForYou';
import { PRICE_WAIT_MS, SimpleBook } from '@/components/simple/SimpleBook';
import { SimpleMoved } from '@/components/simple/SimpleMoved';
import { SimpleWatching } from '@/components/simple/SimpleWatching';
import { useTourNames } from '@/components/watchlist/useTourNames';
import { buildLocalPortfolioHoldings, buildLocalWatchlistRows } from '@/lib/local-dashboard';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT, type LocalHolding } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT, type LocalWatchItem } from '@/lib/local-watchlist';
import type { TourShown } from '@/lib/looking-around';
import type { MarketContextSnapshot } from '@/lib/market-context';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';
import { isPriced } from '@/lib/portfolio-totals';
import { SAMPLE_CURRENCY } from '@/lib/sample-book';
import { useDeviceCurrency } from '@/lib/use-device-currency';
import { useOneNameLimit } from '@/lib/use-one-name-limit';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { useSplitHistory } from '@/lib/use-split-history';
import type { DashboardData, PortfolioHolding, WatchlistRow } from '@/types/scanner';

/**
 * Home on Look around, as look-around-v3.html draws it (frames 1 and 4b): the sample portfolio, which says it is one,
 * or the holdings this visitor keeps on the device, by the one switch Portfolio has too. The page draws these for a
 * visitor and for nobody else. `start` is what this browser last showed, so the first page is already the right one.
 */

/** The date beside Customise, with the amber Sample tag while the sample is shown. */
export function TourHomeDate({ start }: { start: TourShown }) {
  return <HomeDate sample={useTourBook(start) === 'sample'} />;
}

export function TourHomeSwitch({ start }: { start: TourShown }) {
  return <TourBookSwitch book={useTourBook(start)} />;
}

/** The portfolio card. What the visitor keeps is read and priced here on the device, as Solo's is. */
export function TourHomeBook({ data, sample, market, start }: { data: DashboardData; sample: PortfolioHolding[]; market?: MarketContextSnapshot; start: TourShown }) {
  return useTourBook(start) === 'sample'
    ? <SimpleBook key="sample" data={{ ...data, portfolio: sample, baseCurrency: SAMPLE_CURRENCY }} market={market} sample />
    : <SimpleBook key="mine" data={{ ...data, mode: 'solo' }} market={market} />;
}

/** What moved your portfolio: the visitor's own holdings on Mine, read on the device as Solo's are. The sample has no such card. */
export function TourHomeMoved({ data, start }: { data: DashboardData; start: TourShown }) {
  return useTourBook(start) === 'sample' ? null : <SimpleMoved key="mine" data={{ ...data, mode: 'solo' }} />;
}

type NextShared = Pick<ComponentProps<typeof NextForYou>, 'reader' | 'away' | 'nowIso' | 'events' | 'calendarSource' | 'calendarUnavailable'>;

/** Next for you: one step to make the sample theirs, or the facts about what they keep on this device. */
export function TourHomeNext({ data, start, ...shared }: { data: DashboardData; start: TourShown } & NextShared) {
  return useTourBook(start) === 'sample'
    ? <NextForYou {...shared} place="sample" mode="supabase" holdings={[]} watchlist={[]} watchedSymbols={[]} signals={[]} />
    : <DeviceNext data={data} {...shared} />;
}

function DeviceNext({ data, ...shared }: { data: DashboardData } & NextShared) {
  const [kept, setKept] = useState<{ held: LocalHolding[]; watched: LocalWatchItem[]; riskComfort: string | null } | null>(null);
  const [waited, setWaited] = useState(false);
  const quotes = useSoloQuotes(data.signals, true);
  const limit = useOneNameLimit(null, true);
  const currency = useDeviceCurrency(true);
  const splitHistory = useSplitHistory((kept?.watched ?? []).filter((item) => item.targetBuyPrice).map((item) => item.symbol));
  useEffect(() => {
    const read = () => setKept({ held: loadLocalHoldings(), watched: loadLocalWatchlist(), riskComfort: loadOnboardingSummary()?.riskComfort ?? null });
    read();
    const timer = window.setTimeout(() => setWaited(true), PRICE_WAIT_MS);
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, read);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, read);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, read);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, read);
    };
  }, []);
  const holdings = useMemo(() => buildLocalPortfolioHoldings(kept?.held ?? [], data.signals, quotes, { awaitSplits: true }), [kept, data.signals, quotes]);
  const watchlist = useMemo(() => buildLocalWatchlistRows(kept?.watched ?? [], data.signals, quotes, splitHistory), [kept, data.signals, quotes, splitHistory]);
  return (
    <NextForYou
      {...shared}
      place="visitor"
      mode="solo"
      // No price is called missing while the first read of them is still running.
      reading={kept === null || (!waited && holdings.some((holding) => !isPriced(holding) && !holding.retired))}
      holdings={holdings}
      watchlist={watchlist}
      watchedSymbols={(kept?.watched ?? []).map((item) => item.symbol)}
      signals={data.signals}
      fx={data.fx}
      baseCurrency={currency ?? null}
      riskComfort={kept?.riskComfort ?? null}
      maxPositionPct={limit.own ? limit.pct : null}
    />
  );
}

/** The names this visitor watches once there is one, and the sample names until then. */
export function TourHomeWatching({ data, sample, start }: { data: DashboardData; sample: WatchlistRow[]; start: TourShown }) {
  return useTourNames(start) === 'sample'
    ? <SimpleWatching key="sample" data={{ ...data, watchlist: sample }} sample />
    : <SimpleWatching key="mine" data={{ ...data, mode: 'solo' }} />;
}

/**
 * Home's foot on Look around. Which prices are on the page depends on what the visitor is shown: the sample's are
 * named with their sources, and their own are read on this device, where no source can be claimed for them. The page
 * makes the foot for each case and this picks the true one.
 */
export function TourHomeFoot({ book, names, feet }: { book: TourShown; names: TourShown; feet: Record<'sample' | 'sampleBook' | 'sampleNames' | 'mine', ReactNode> }) {
  const sampleBook = useTourBook(book) === 'sample';
  const sampleNames = useTourNames(names) === 'sample';
  return <>{feet[sampleBook && sampleNames ? 'sample' : sampleBook ? 'sampleBook' : sampleNames ? 'sampleNames' : 'mine']}</>;
}

/** What an account would do for this visitor, on Home's one account line. */
export function TourAccountWords({ start }: { start: TourShown }) {
  const book = useTourBook(start);
  // Not read yet is null. A visitor shown Mine kept a holding here last time, so until this browser is read the line
  // already says holdings come along, without their number: the words then stay the same length, and on a small phone
  // the same number of lines, so Sign in and Create account do not move.
  const [held, setHeld] = useState<number | null>(null);
  useEffect(() => {
    const read = () => setHeld(loadLocalHoldings().length);
    read();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, read);
    return () => window.removeEventListener(PORTFOLIO_CHANGED_EVENT, read);
  }, []);
  if (book !== 'mine' || held === 0) return <>See your own holdings on every device</>;
  return <>{held === null ? 'Your holdings come along' : comeAlong(held)}</>;
}
