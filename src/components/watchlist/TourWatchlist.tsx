'use client';

import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';
import { SoloWatchlistMetrics } from '@/components/watchlist/LocalWatchRules';
import { WatchlistCounts } from '@/components/watchlist/WatchlistCounts';
import { WatchlistHeading } from '@/components/watchlist/WatchlistIntro';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { useTourNames } from '@/components/watchlist/useTourNames';
import type { TourShown } from '@/lib/looking-around';
import type { SignalRow, WatchlistRow } from '@/types/scanner';

/**
 * Watchlist on Look around. look-around-v3.html gives it the Sample tag and no switch, so it is a short sample list
 * that says so until the visitor adds a name, and then it is theirs. A sample name has no level, and nothing to edit,
 * remove or be alerted on.
 */
export function TourWatchlist({ sample, signals, groups, simple, start }: {
  sample: WatchlistRow[];
  signals: SignalRow[];
  groups?: Readonly<Record<string, string>>;
  simple: boolean;
  start: TourShown;
}) {
  const mine = useTourNames(start) === 'mine';
  return (
    <>
      <WatchlistHeading sample={!mine} />
      {mine ? <SoloWatchlistMetrics signals={signals} simple={simple} /> : <WatchlistCounts rows={sample} simple={simple} />}
      <WatchTriggers
        key={mine ? 'mine' : 'sample'}
        rows={mine ? [] : sample.map((row) => ({ ...row, watchOnly: true, notes: '' }))}
        signals={signals}
        soloMode={mine}
        hostedScores
        simple={simple}
        groups={groups}
      />
      {/* Under the names, as on the reader's own list. */}
      <section id="watch-rule" data-holds-place className="scroll-mt-20 rounded-panel border border-line bg-panel px-[12px] pb-[2px] pt-[12px]">
        <AddWatchRuleForm onTour />
      </section>
    </>
  );
}
