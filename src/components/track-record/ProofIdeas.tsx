'use client';

import { List } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { LogoTile } from '@/components/LogoTile';
import { Action, ListCard, PlainRow } from '@/components/ScreenKit';
import { PageHeader, Segmented } from '@/components/ScreenKitForms';
import { endedListing, type EndedListing } from '@/lib/ended-listings';
import { roundsToNothing } from '@/lib/format';
import { exchangeOf } from '@/lib/market-calendar';
import type { FinishedIdea, PicksProof, ProofIdea, RunningIdea } from '@/lib/picks-proof';
import { dayWords, formatPct } from '@/lib/track-record';
import { tradingDayAfter } from '@/lib/trading/pretend-trades';
import { ideasWords, resultDue, shortDay, withCommas } from './ProofCard';

/**
 * Every idea behind the card's bars, one by one, winner or loser: track-record-proof-v3.html, one tap down. The ones
 * still waiting come first, then the finished ones newest first, then the ones with nothing to compare and why.
 */

const PAGE = 20;
type Side = 'all' | 'ahead' | 'behind';

function IdeaRow({ idea, year, children }: { idea: ProofIdea; year: string; children: ReactNode }) {
  return (
    <li className="flex min-h-[52px] items-center gap-[12px] border-b border-line py-[6px] last:border-b-0">
      <LogoTile symbol={idea.symbol} />
      <span className="min-w-0 flex-1">
        <span className="block break-words text-body font-semibold text-ink">{idea.symbol}</span>
        <span className="block text-xs text-ink-3">{shortDay(idea.day, !idea.day.startsWith(year))}</span>
      </span>
      <span className="shrink-0 text-right tabular-nums">{children}</span>
    </li>
  );
}

function RunningRow({ idea, year, now }: { idea: RunningIdea; year: string; now: Date }) {
  const due = resultDue(idea, now);
  const ends = idea.endsOn ? shortDay(idea.endsOn, !idea.endsOn.startsWith(year)) : null;
  return (
    <IdeaRow idea={idea} year={year}>
      <span className="block text-body text-ink">{due ? 'Result due' : 'Running'}</span>
      <span className="block text-xs text-ink-3">{ends === null ? 'End day not known yet' : due ? `Ended ${ends}` : `Ends ${ends}`}</span>
    </IdeaRow>
  );
}

function FinishedRow({ idea, year }: { idea: FinishedIdea; year: string }) {
  const tone = roundsToNothing(idea.pickPct) ? 'text-ink' : idea.pickPct > 0 ? 'text-positive' : 'text-negative-soft';
  return (
    <IdeaRow idea={idea} year={year}>
      <span className={`block text-body font-semibold ${tone}`}>{formatPct(idea.pickPct)}</span>
      <span className="block text-xs text-ink-3">{`Fund ${formatPct(idea.fundPct)}, ${idea.pickPct > idea.fundPct ? 'ahead' : 'behind'}`}</span>
    </IdeaRow>
  );
}

/** "Bought by Skyworks on 5 Oct 2026", from the listing's own short words. */
function whatHappened({ short, ended }: EndedListing): string {
  const on = dayWords(ended);
  return short.replace(`, ${on}`, ` on ${on}`);
}

/**
 * "Bought by Skyworks on 5 Oct 2026, so it has no price after 20 days", where contracts/ended-listings.json holds what
 * happened and it happened inside the idea's own 20 trading days. Otherwise the plain words: a stock whose days were
 * over before then has no price for some other reason.
 */
function whyNoPrice({ symbol, day }: ProofIdea, plain: string): string {
  const listing = endedListing(symbol);
  const last = tradingDayAfter(day, 20, exchangeOf(symbol));
  if (!listing || last === null || listing.ended <= day || listing.ended > last) return plain;
  return `${whatHappened(listing)}, so it has no price after 20 days`;
}

/** "Bought by Synopsys on 17 Jul 2025, before this flag": the letters no longer stood for that company. */
function whyNotItsOwn({ symbol }: ProofIdea): string {
  const listing = endedListing(symbol);
  return listing ? `${whatHappened(listing)}, before this flag` : 'The ticker had changed hands before this flag';
}

/** The ideas with nothing to compare, each with its reason. */
function NotComparable({ proof, year }: { proof: PicksProof; year: string }) {
  const why = [
    ...proof.noPrice.map((idea) => ({ idea, reason: whyNoPrice(idea, 'No price after 20 days') })),
    ...proof.noResult.map((idea) => ({ idea, reason: whyNoPrice(idea, 'No result kept') })),
    ...proof.noFund.map((idea) => ({ idea, reason: 'No fund figure for its days' })),
    ...proof.notItsOwn.map((idea) => ({ idea, reason: whyNotItsOwn(idea) })),
  ];
  if (why.length === 0 && proof.raisedChecked) return null;
  return (
    <ListCard title="Not comparable, and why">
      {why.map(({ idea, reason }) => (
        <li key={`${idea.symbol}-${idea.day}-${reason}`} className="flex min-h-[52px] items-center gap-[12px] border-b border-line py-[6px] last:border-b-0">
          <LogoTile symbol={idea.symbol} />
          <span className="min-w-0 flex-1">
            <span className="block break-words text-body font-semibold text-ink">{`${idea.symbol}, ${shortDay(idea.day, !idea.day.startsWith(year))}`}</span>
            <span className="block text-xs text-ink-3">{reason}</span>
          </span>
        </li>
      ))}
      {proof.raisedChecked ? null : <PlainRow icon={List} group="practice" name="Ideas with no result kept" second="Could not be counted just now" />}
    </ListCard>
  );
}

export function ProofIdeas({ proof, onBack, now = new Date() }: { proof: PicksProof; onBack: () => void; now?: Date }) {
  const [side, setSide] = useState<Side>('all');
  const [shown, setShown] = useState(PAGE);
  const year = String(now.getFullYear());
  const rows = [
    ...(side === 'all' ? proof.running.map((idea) => <RunningRow key={`${idea.symbol}-${idea.day}-running`} idea={idea} year={year} now={now} />) : []),
    ...proof.finished
      .filter((idea) => side === 'all' || (idea.pickPct > idea.fundPct) === (side === 'ahead'))
      // A name can be here twice on one day, where two four-week stretches meet.
      .map((idea, i) => <FinishedRow key={`${idea.symbol}-${idea.day}-${i}`} idea={idea} year={year} />),
  ];
  const behind = proof.compared - proof.beatFund;
  const title = { all: `${proof.raisedChecked ? 'All ' : ''}${ideasWords(proof.ideas)}`, ahead: `${withCommas(proof.beatFund)} ahead of the fund`, behind: `${withCommas(behind)} behind the fund` }[side];
  return (
    <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
      <PageHeader title={title} sub="By day flagged, 20 trading days each" onBack={onBack} />
      <Segmented
        label="Which ideas"
        value={side}
        onChange={(next) => { setSide(next); setShown(PAGE); }}
        options={[{ value: 'all', label: 'All' }, { value: 'ahead', label: 'Ahead' }, { value: 'behind', label: 'Behind' }]}
      />
      {rows.length ? (
        <ListCard label={title}>
          {rows.slice(0, shown)}
        </ListCard>
      ) : (
        <p className="text-sub text-ink-3">{side === 'all' ? 'None to compare yet.' : 'None so far.'}</p>
      )}
      {rows.length > shown ? <Action quiet wide onClick={() => setShown((count) => count + PAGE)}>Show more</Action> : null}
      {side === 'all' ? <NotComparable proof={proof} year={year} /> : null}
    </div>
  );
}

const IDEAS = 'trackRecordIdeas';
const openIn = (state: unknown): boolean => Boolean(state && typeof state === 'object' && (state as Record<string, unknown>)[IDEAS]);

/**
 * The list opens at the page's own address as a history entry, so Back (the button or the phone's own gesture) returns
 * to the page and does not leave it. A reload opens on the page.
 */
export function useIdeasOpen(): { open: boolean; show: () => void; back: () => void } {
  const [open, setOpen] = useState(false);
  const go = useCallback((next: boolean) => {
    setOpen(next);
    window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    const state = window.history.state as Record<string, unknown> | null;
    if (openIn(state)) {
      const { [IDEAS]: _stale, ...rest } = state ?? {};
      window.history.replaceState(rest, '', window.location.href);
    }
    const onPop = (event: PopStateEvent) => go(openIn(event.state));
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setOpen(openIn(window.history.state));
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('pageshow', onShow);
    };
  }, [go]);
  const show = () => {
    window.history.pushState({ ...((window.history.state as Record<string, unknown> | null) ?? {}), [IDEAS]: true }, '', window.location.href);
    go(true);
  };
  const back = () => {
    if (openIn(window.history.state)) window.history.back();
    else go(false);
  };
  return { open, show, back };
}
