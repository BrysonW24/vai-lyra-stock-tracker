'use client';

import { useEffect, useState } from 'react';
import { HomeDate } from '@/components/HomeDate';
import { comeAlong, TourBookSwitch, useTourBook } from '@/components/portfolio/TourBookSwitch';
import { SimpleBook } from '@/components/simple/SimpleBook';
import { SimpleWatching } from '@/components/simple/SimpleWatching';
import { useTourNames } from '@/components/watchlist/useTourNames';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import type { TourShown } from '@/lib/looking-around';
import type { MarketContextSnapshot } from '@/lib/market-context';
import { SAMPLE_CURRENCY } from '@/lib/sample-book';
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

/** The names this visitor watches once there is one, and the sample names until then. */
export function TourHomeWatching({ data, sample, start }: { data: DashboardData; sample: WatchlistRow[]; start: TourShown }) {
  return useTourNames(start) === 'sample'
    ? <SimpleWatching key="sample" data={{ ...data, watchlist: sample }} sample />
    : <SimpleWatching key="mine" data={{ ...data, mode: 'solo' }} />;
}

/** What an account would do for this visitor, on Home's one account line. */
export function TourAccountWords({ start }: { start: TourShown }) {
  const book = useTourBook(start);
  const [held, setHeld] = useState(0);
  useEffect(() => {
    const read = () => setHeld(loadLocalHoldings().length);
    read();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, read);
    return () => window.removeEventListener(PORTFOLIO_CHANGED_EVENT, read);
  }, []);
  return <>{book === 'mine' && held > 0 ? comeAlong(held) : 'See your own holdings on every device'}</>;
}
