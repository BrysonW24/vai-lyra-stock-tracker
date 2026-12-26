import type { ReactNode } from 'react';
import { CalendarDays } from 'lucide-react';
import { SourceLine } from '@/components/ScreenKit';
import { dayLabel } from '@/lib/local-day';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';
import { priceSources } from '@/lib/price-as-of';
import { scoreDaysShort } from '@/lib/mark-price';
import { isKnown } from '@/lib/score-words';
import type { CommandSectionNode } from '@/components/CommandLayout';
import type { DashboardData } from '@/types/scanner';
import type { SetupStatus } from '@/lib/setup-status';
import type { MarketContextSnapshot } from '@/lib/market-context';
import { SimpleGovernment } from '@/components/simple/SimpleGovernment';
import { askWhatMoved } from '@/components/chat/card-questions';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { SimpleBook } from '@/components/simple/SimpleBook';
import { SimpleMoved } from '@/components/simple/SimpleMoved';
import { CardErrorBoundary } from '@/components/CardErrorBoundary';
import { SimpleWatching } from '@/components/simple/SimpleWatching';
import { SimpleSetups } from '@/components/simple/SimpleSetups';
import { marketSessions, moveSession, sessionWords } from '@/lib/home-words';
import { SimpleBiggestMoves, biggestMoves } from '@/components/simple/SimpleBiggestMoves';
import { SimpleSetup } from '@/components/simple/SimpleSetup';

/**
 * The calm cards of Home, as widgets.
 *
 * These began as the Simple view (founder brief 2026-09-09: portfolio, news, government money,
 * the small caps riding that money, and which themes are running). Since 2026-12-14 Home is one
 * screen for everyone, made of widgets the reader can add, remove and reorder; `homeWidgets`
 * hands each card to that frame. The first four are on by default; the rest wait in Customise.
 *
 * Every card obeys the standing sample-data rule - live rows render as data, sample rows only
 * on the demo tour under a label, and a live surface with no feed says so instead of inventing one.
 */

/** A price on Home that is not one of the scan's own rows: a holding, a watched name, a sample row. */
type PricedRow = { priceSource?: string | null };

export interface HomeSourceOptions {
  now?: Date;
  /**
   * Prices on the page that `data` does not hold: Look around keeps its sample holdings and sample names apart from
   * the visitor's own, so the page passes the ones it is showing.
   */
  shown?: readonly PricedRow[];
  /**
   * Some prices on the page are read in the browser (Solo's book, "Mine" on Look around), where the server cannot
   * name their source. The line then speaks for the scanned prices alone and claims no others; with a sample's
   * rows shown beside them (`shown`), for the scan and the sample.
   */
  onDevice?: boolean;
}

/**
 * What Home's foot says about its figures, as short lines that each fit one line of a 320 phone while the scan holds
 * two exchanges, as it does (a third would make the closes line wrap, still true), so the foot is one height whatever
 * the markets are doing:
 *   "Prices: Yahoo Finance and EODHD"      every source of a price on the page
 *   "Closes: US Thursday, ASX Friday"      each exchange's session once, on its own clock (home-words.ts)
 *   "Scores: Lyra"                         always, while a score is shown; with their close when it is not the prices'
 * Nothing at all over samples or a failed read: no source is claimed for figures that are not there.
 */
export function homeSourceLines(data: DashboardData, { now, shown = [], onDevice = data.mode === 'solo' }: HomeSourceOptions = {}): string[] {
  const sessions = marketSessions(data, now);
  const closes = sessionWords(sessions, now);
  if (!closes) return [];
  const real = data.signals.filter((signal) => !signal.sample);
  // Named for what the sources are of: the scan's prices alone, or the scan's and a sample's shown beside them.
  const label = !onDevice ? 'Prices' : shown.length > 0 ? 'Scan and sample' : 'Scanned prices';
  const prices = `${label}: ${priceSources([...real.map(() => ({})), ...data.portfolio, ...data.watchlist, ...shown])}`;
  const scored = real.filter((signal) => isKnown(signal.score));
  if (scored.length === 0) return [prices, closes];
  const scoredDays = new Set(scored.map((signal) => signal.scoredDay ?? null));
  const [oneDay] = scoredDays;
  const withPrices = scored.every((signal) => signal.scoredDay && signal.scoredDay === moveSession(signal)?.day);
  const scores = withPrices
    ? 'Scores: Lyra'
    : scoredDays.has(null)
      ? 'Scores: Lyra, close not recorded'
      : scoredDays.size === 1 && oneDay
        ? `Scores: Lyra, ${dayLabel(oneDay)} close`
        : `Scores: Lyra, ${scoreDaysShort(scored, now) ?? 'not all from one close'}`;
  return [prices, closes, scores];
}

/** Only while Ones to watch is on Home. Which cards are on is known in the browser alone, so the style sheet decides. */
const WITH_SETUPS = '[body:not(:has([data-widget=setups]))_&]:hidden';

/**
 * The small lines under the widgets: where the figures are from and which close, the sources of Ones to watch's
 * reasons (`also`, written as on the stock page: "Contracts: USAspending"), that this is research, and how it works.
 * Each is one line at 320, and the same lines are there in every state of the markets, so the foot is one height.
 */
export function HomeFootLink({ data, also = [], ...options }: { data?: DashboardData; also?: readonly string[] } & HomeSourceOptions) {
  const lines = (data ? homeSourceLines(data, options) : []).map((text) => ({ text }));
  const reasons = also.length ? [{ text: also.map((source) => source.replace(/ /g, '\u00a0')).join(' · '), className: WITH_SETUPS }] : [];
  return (
    <div className="px-1 pt-1" data-home-foot>
      <SourceLine lines={[...lines, ...reasons]} />
      {/* Home says once what the score is worth, here with its sources: the cards above carry no line of their own. */}
      <ScoreLabel />
    </div>
  );
}

export interface SimpleHomeProps {
  data: DashboardData;
  /** Small companies with a government backer on record (`governmentBackedCount`). */
  governmentBacked: number;
  /** The themes with the highest research score (`leadingThemes`). */
  leadingThemes: string[];
  /** Real per-user setup state; drives the progressive onboarding checklist. */
  setupStatus: SetupStatus;
  /**
   * The Australian economy read (founder brief 2026-11-18). A SLOT, not data: the page passes it
   * wrapped in Suspense so a slow ABS/RBA answer streams in without holding up the rest.
   */
  economySlot?: ReactNode;
  comingUpSlot?: ReactNode;
  /**
   * "Ones to watch" with its 30-day lines. A SLOT, as the economy read is: the page passes the card inside
   * Suspense, so a slow price source streams the lines in and never holds Home back. Left out, the card is
   * drawn with no lines.
   */
  setupsSlot?: ReactNode;
  /** The page's market read: Your book sets the S&P 500's move beside its own. */
  market?: MarketContextSnapshot;
}

/**
 * The calm cards, each as one Home widget, in their default order. Which are on before the reader
 * has chosen is set in `HOME_WIDGETS` (book, what moved it, names you watch, setups, movers, next dates).
 */
export function homeWidgets({
  data,
  governmentBacked,
  leadingThemes,
  setupStatus,
  economySlot,
  comingUpSlot,
  setupsSlot,
  market,
}: SimpleHomeProps): CommandSectionNode[] {
  const moves = biggestMoves(data);

  return [
    { id: 'book', node: <CardErrorBoundary><SimpleBook data={data} market={market} /></CardErrorBoundary> },
    { id: 'moved', node: <CardErrorBoundary><SimpleMoved data={data} /></CardErrorBoundary> },
    { id: 'watching', node: <CardErrorBoundary><SimpleWatching data={data} /></CardErrorBoundary> },
    { id: 'setups', node: <CardErrorBoundary>{setupsSlot ?? <SimpleSetups data={data} />}</CardErrorBoundary> },
    // With no real move to show there is no card at all: an empty box only said it was empty.
    { id: 'movers', node: moves.length ? <CardErrorBoundary><SimpleBiggestMoves moves={moves} ask={askWhatMoved(data)} /></CardErrorBoundary> : null },
    {
      id: 'coming-up',
      node: comingUpSlot ?? (
        <SimpleSection title="Coming up" icon={CalendarDays} href="/calendar" linkLabel="Open calendar" sub="Checking upcoming events" />
      ),
    },
    { id: 'setup', node: <SimpleSetup status={setupStatus} /> },
    { id: 'economy', node: economySlot ?? null },
    { id: 'government', node: <SimpleGovernment backed={governmentBacked} leaders={leadingThemes} /> },
  ];
}
