import type { ReactNode } from 'react';
import { ArrowUpDown, CalendarDays, Layers, Sprout } from 'lucide-react';
import { PlainRow, SourceLine, TickerRow } from '@/components/ScreenKit';
import type { CommandSectionNode } from '@/components/CommandLayout';
import type { DashboardData } from '@/types/scanner';
import type { GovAward } from '@/lib/gov-awards';
import type { GovAwardsProvenance } from '@/lib/ingestion/usaspending';
import type { LifecycleCandidate } from '@/lib/small-cap-lifecycle';
import type { Theme, ThemeMaturity } from '@/lib/world-radar';
import type { SetupStatus } from '@/lib/setup-status';
import { SimpleAwards, HomeAwards } from '@/components/simple/SimpleAwards';
import { awardDate, leadSentence } from '@/components/simple/award-text';
import { SimpleSection, SimpleEmpty } from '@/components/simple/SimpleSection';
import { SimpleBook } from '@/components/simple/SimpleBook';
import { CardErrorBoundary } from '@/components/CardErrorBoundary';
import { SimpleWatching } from '@/components/simple/SimpleWatching';
import { SimpleSetups } from '@/components/simple/SimpleSetups';
import { industryOf, latestSession } from '@/lib/home-words';
import { MoverPair, type Mover } from '@/components/ScreenKitCards';
import { formatMove, moveSide } from '@/lib/updates/flat-band';
import { SimpleSetup } from '@/components/simple/SimpleSetup';
import { HelpDrawer, type HelpTerm } from '@/components/education/HelpDrawer';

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

const THEME_STAGES: Record<ThemeMaturity, HelpTerm> = {
  early: { term: 'Early', what: 'The theme is taking shape and evidence is still limited.' },
  emerging: { term: 'Emerging', what: 'The first signs of adoption or investment are visible.' },
  accelerating: { term: 'Accelerating', what: 'Evidence of adoption and investment is building.' },
  crowded: { term: 'Crowded', what: 'Many investors already favour the theme, leaving it more exposed if sentiment turns.' },
  'bubble-risk': { term: 'Bubble risk', what: 'Expectations may have run ahead of the evidence.' },
  cooling: { term: 'Cooling', what: 'Interest and investment are slowing.' },
};

/** The one small line under the widgets: which close the figures are from, that this is research, and how it works. */
export function HomeFootLink({ data }: { data?: DashboardData }) {
  const session = data ? latestSession(data) : null;
  return (
    <div className="px-1 pt-1">
      <SourceLine source={session ? (session.open ? 'Session open' : `${session.day}'s close`) : undefined} />
    </div>
  );
}

export interface SimpleHomeProps {
  data: DashboardData;
  /** Omit to wait until this optional widget is visible before starting the public read. */
  awards?: GovAward[];
  awardsSource?: GovAwardsProvenance;
  awardsFetchedAt?: string;
  /** Small caps whose backing profile names a government body. */
  govBackedCaps: LifecycleCandidate[];
  /** Top themes by authored research score, highest first. */
  themes: Theme[];
  themeCount: number;
  /** Real per-user setup state; drives the progressive onboarding checklist. */
  setupStatus: SetupStatus;
  /**
   * The Australian economy read (founder brief 2026-11-18). A SLOT, not data: the page passes it
   * wrapped in Suspense so a slow ABS/RBA answer streams in without holding up the rest.
   */
  economySlot?: ReactNode;
  comingUpSlot?: ReactNode;
}

/**
 * The calm cards, each as one Home widget, in their default order. Which are on before the reader
 * has chosen is set in `HOME_WIDGETS` (book, names you watch, setups, movers, next dates).
 */
export function homeWidgets({
  data,
  awards,
  awardsSource,
  awardsFetchedAt,
  govBackedCaps,
  themes,
  themeCount,
  setupStatus,
  economySlot,
  comingUpSlot,
}: SimpleHomeProps): CommandSectionNode[] {
  const movers = topMovers(data);
  const session = latestSession(data);
  const mover = (signal: DashboardData['signals'][number]): Mover => ({
    symbol: signal.symbol,
    move: formatMove(signal.priceChange1d),
    tone: signal.priceChange1d > 0 ? 'up' : 'down',
    company: signal.companyName === signal.symbol ? undefined : signal.companyName,
    group: industryOf(data, signal.symbol),
    href: `/tickers/${signal.symbol}`,
  });

  return [
    { id: 'book', node: <CardErrorBoundary><SimpleBook data={data} /></CardErrorBoundary> },
    { id: 'watching', node: <CardErrorBoundary><SimpleWatching data={data} /></CardErrorBoundary> },
    { id: 'setups', node: <CardErrorBoundary><SimpleSetups data={data} /></CardErrorBoundary> },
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
    {
      id: 'awards',
      node: awards && awardsSource
        ? <SimpleAwards awards={awards} awardsSource={awardsSource} awardsFetchedAt={awardsFetchedAt} />
        : <HomeAwards />,
    },
    {
      id: 'gov-caps',
      node: (
        <SimpleSection
          title="Small caps with government backing"
          icon={Sprout}
          group="discover"
          sub="Research notes, older examples included"
          href="/small-caps"
          linkLabel="All small caps"
          rows={govBackedCaps.length > 0}
        >
          {govBackedCaps.length === 0 ? (
            <SimpleEmpty>
              No small-cap government backing in the research notes.
            </SimpleEmpty>
          ) : (
            <ul>
              {govBackedCaps.slice(0, 3).map((cap) => {
                // The backing evidence itself - a real, specific award or programme: who, when, and
                // the note's first whole sentence (or all of it, when a cut would drop a condition).
                // The note in full is on the company's page, which the row opens. The lifecycle
                // engine's whyNow line is templated and reads the same on every row, so it stands in
                // only when no backer is named. The theme is on /small-caps, which groups by theme.
                const backer = cap.backing.sources.find((s) => s.kind === 'government');
                const date = backer?.date ? awardDate(backer.date) : null;
                return (
                  <TickerRow
                    key={cap.symbol}
                    symbol={cap.symbol}
                    company={cap.name}
                    href={`/small-caps/${cap.symbol}`}
                    below={
                      backer ? (
                        <div className="text-xs leading-snug text-ink-3">
                          <p>
                            <span className="font-semibold text-ink-2">{backer.name}</span>
                            {date ? (
                              <>
                                {' \u00b7 '}
                                <time dateTime={backer.date}>{date}</time>
                              </>
                            ) : null}
                          </p>
                          {backer.detail.trim() ? <p className="mt-0.5 break-words">{leadSentence(backer.detail)}</p> : null}
                        </div>
                      ) : (
                        <p className="break-words text-xs leading-snug text-ink-3">{cap.whyNow}</p>
                      )
                    }
                  />
                );
              })}
            </ul>
          )}
        </SimpleSection>
      ),
    },
    {
      id: 'themes',
      node: (
        <SimpleSection
          title="What is running right now"
          icon={Layers}
          group="discover"
          sub={themes.length > 0 ? 'Average of two analyst scores out of 100' : undefined}
          chip={themes.length > 0 ? (
            <HelpDrawer
              title="What theme stages mean"
              terms={Object.values(THEME_STAGES)}
              footnote="Stages describe the research view of adoption and investor interest."
            />
          ) : undefined}
          href="/themes"
          linkLabel={`All ${themeCount} themes`}
          rows={themes.length > 0}
        >
          {themes.length === 0 ? (
            <SimpleEmpty>No themes on file.</SimpleEmpty>
          ) : (
            // Name, score and stage; each theme's thesis is the first line of its own page.
            <ul>
              {themes.slice(0, 3).map((theme) => (
                <PlainRow
                  key={theme.slug}
                  name={theme.name}
                  value={`${(theme.momentum + theme.capitalFlow) / 2}/100`}
                  second={THEME_STAGES[theme.maturity].term}
                  href={`/themes/${theme.slug}`}
                />
              ))}
            </ul>
          )}
        </SimpleSection>
      ),
    },
  ];
}
