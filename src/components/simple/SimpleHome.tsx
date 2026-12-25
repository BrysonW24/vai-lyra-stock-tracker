import type { ReactNode } from 'react';
import { ArrowUpDown, CalendarDays } from 'lucide-react';
import { SourceLine } from '@/components/ScreenKit';
import { dayLabel } from '@/lib/local-day';
import { priceSources } from '@/lib/price-as-of';
import { isKnown } from '@/lib/score-words';
import type { CommandSectionNode } from '@/components/CommandLayout';
import type { DashboardData } from '@/types/scanner';
import type { SetupStatus } from '@/lib/setup-status';
import type { MarketContextSnapshot } from '@/lib/market-context';
import { SimpleGovernment } from '@/components/simple/SimpleGovernment';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { SimpleBook } from '@/components/simple/SimpleBook';
import { CardErrorBoundary } from '@/components/CardErrorBoundary';
import { SimpleWatching } from '@/components/simple/SimpleWatching';
import { SimpleSetups } from '@/components/simple/SimpleSetups';
import { industryOf, latestSession, moveDayWords, sharedSession } from '@/lib/home-words';
import { MoverPair, type Mover } from '@/components/ScreenKitCards';
import { formatMove, moveSide } from '@/lib/updates/flat-band';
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

/**
 * Row 519, audit A2, drawn as revision 3: "what moved" as the two biggest rises beside the two
 * biggest falls, from the scan's own quotes. Only a real read counts: a database scan, or a Solo row
 * recomputed from public daily prices. An authored row (the demo set, or a Solo row whose refresh
 * failed) never does, nor a move inside the flat band.
 */
export function topMovers(data: DashboardData, each = 2) {
  if (data.unavailable) return { up: [], down: [] };
  const realRead = (signal: DashboardData['signals'][number]) =>
    !signal.sample && (data.generatedFrom === 'supabase' || signal.scoredOn === 'daily');
  const moved = data.signals.filter((signal) => realRead(signal) && Number.isFinite(signal.priceChange1d));
  const side = (which: 'up' | 'down') => moved.filter((signal) => moveSide(signal.priceChange1d) === which);
  return {
    up: side('up').sort((a, b) => b.priceChange1d - a.priceChange1d).slice(0, each),
    down: side('down').sort((a, b) => a.priceChange1d - b.priceChange1d).slice(0, each),
  };
}

/**
 * Where Home's figures are from and which close: "Prices: Yahoo Finance, scores: Lyra, Friday's close". The scores
 * are named with the prices only when every one is from that same close. While a session is open they are not, so
 * they say their own. Solo's book is priced on the device, so there the line speaks for the scanned names alone.
 */
export function homeSource(data: DashboardData, now?: Date): string | undefined {
  const session = latestSession(data, now);
  if (!session) return undefined;
  const real = data.signals.filter((signal) => !signal.sample);
  const prices = `${data.mode === 'solo' ? 'Scanned prices' : 'Prices'}: ${priceSources([...real.map(() => ({})), ...data.portfolio, ...data.watchlist])}`;
  const scored = real.filter((signal) => isKnown(signal.score));
  if (session.open) {
    const days = new Set(scored.map((signal) => signal.scoredDay ?? null));
    const [day] = days;
    return `${prices}, session open${days.size === 1 && day ? `, scores: Lyra, ${dayLabel(day)} close` : ''}`;
  }
  const together = scored.length > 0 && scored.every((signal) => signal.scoredDay && signal.scoredDay === signal.priceDay);
  return `${prices}${together ? ', scores: Lyra' : ''}, ${session.day}'s close`;
}

/**
 * The one small line under the widgets: where the figures are from and which close, that this is research, and how it works.
 * `also` are the sources of Ones to watch's reasons, written as on the stock page: "Contracts: USAspending", each on one
 * line. They are named only while that card is on Home: which cards are on is known in the browser alone, so both lines
 * are here and the style sheet shows the one that is true.
 */
export function HomeFootLink({ data, also = [] }: { data?: DashboardData; also?: readonly string[] }) {
  const prices = data ? homeSource(data) : undefined;
  const all = [prices, ...also.map((source) => source.replace(/ /g, '\u00a0'))].filter(Boolean).join('\u00a0· ');
  if (also.length === 0) return <div className="px-1 pt-1"><SourceLine source={prices} /></div>;
  return (
    <div className="px-1 pt-1">
      <div data-foot-with="setups" className="[body:not(:has([data-widget=setups]))_&]:hidden"><SourceLine source={all} /></div>
      <div data-foot-without="setups" className="[body:has([data-widget=setups])_&]:hidden"><SourceLine source={prices} /></div>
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
 * has chosen is set in `HOME_WIDGETS` (book, names you watch, setups, movers, next dates).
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
  const movers = topMovers(data);
  // The card names one day only when every row shown is from it; otherwise each row says its own.
  const session = sharedSession([...movers.up, ...movers.down]);
  const mover = (signal: DashboardData['signals'][number]): Mover => ({
    symbol: signal.symbol,
    move: formatMove(signal.priceChange1d),
    tone: signal.priceChange1d > 0 ? 'up' : 'down',
    company: signal.companyName === signal.symbol ? undefined : signal.companyName,
    group: [industryOf(data, signal.symbol), session ? null : moveDayWords([signal])].filter(Boolean).join(' · ') || undefined,
    href: `/tickers/${signal.symbol}`,
  });

  return [
    { id: 'book', node: <CardErrorBoundary><SimpleBook data={data} market={market} /></CardErrorBoundary> },
    { id: 'watching', node: <CardErrorBoundary><SimpleWatching data={data} /></CardErrorBoundary> },
    { id: 'setups', node: <CardErrorBoundary>{setupsSlot ?? <SimpleSetups data={data} />}</CardErrorBoundary> },
    {
      // With no real move to show there is no card at all: an empty box only said it was empty.
      id: 'movers',
      node: movers.up.length + movers.down.length === 0 ? null : (
        <SimpleSection title="What moved" icon={ArrowUpDown} group="discover" sub={session ? (session.open ? 'Moving in the session now' : session.day) : undefined} href="/radar" linkLabel="Open radar" bare>
          <div data-movers>
            <MoverPair up={movers.up.map(mover)} down={movers.down.map(mover)} />
          </div>
        </SimpleSection>
      ),
    },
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
