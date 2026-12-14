import { AsOfMark } from '@/components/tickers/AsOfMark';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowUpDown, Briefcase, CalendarDays, Eye, Landmark, Layers, Sprout, Target } from 'lucide-react';
import { SourceLine, TickerRow } from '@/components/ScreenKit';
import type { CommandSectionNode } from '@/components/CommandLayout';
import type { DashboardData } from '@/types/scanner';
import { GOV_AWARDS, type GovAward } from '@/lib/gov-awards';
import type { GovAwardsProvenance } from '@/lib/ingestion/usaspending';
import type { LifecycleCandidate } from '@/lib/small-cap-lifecycle';
import type { Theme, ThemeMaturity } from '@/lib/world-radar';
import type { SetupStatus } from '@/lib/setup-status';
import { formatSignedNumber, relativeTime } from '@/lib/format';
import { SimpleSection, SimpleEmpty } from '@/components/simple/SimpleSection';
import { DataLabel } from '@/components/phone/DataLabel';
import { awardAmount, awardDate, nameCase, sentenceCase } from '@/components/simple/award-text';
import { SimpleBook } from '@/components/simple/SimpleBook';
import { CardErrorBoundary } from '@/components/CardErrorBoundary';
import { SimpleWatching } from '@/components/simple/SimpleWatching';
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

/** The names setting up now, strong setups first, then by score. A name with no signal is not one. */
function topSetups(data: DashboardData) {
  const rank = (status: string) => (status === 'strong_setup' ? 0 : 1);
  return data.signals
    .filter((signal) => !signal.sample && (signal.status === 'strong_setup' || signal.status === 'watchlist_setup') && Number.isFinite(signal.score))
    .sort((a, b) => rank(a.status) - rank(b.status) || b.score - a.score)
    .slice(0, 3);
}

/**
 * Row 519, audit A2: "what moved" in three lines at most, from the scan's own quotes. Used when there
 * are no live headlines (Solo, or a quiet feed), so the home still answers "did anything move?".
 * Only a real read counts: a database scan, or a Solo row recomputed from public daily prices. An
 * authored row (the demo set, or a Solo row whose refresh failed) never does, nor a name that did not
 * move. The biggest moves, either way, come first.
 */
export function topMovers(data: DashboardData) {
  if (data.unavailable) return [];
  const realRead = (signal: DashboardData['signals'][number]) =>
    !signal.sample && (data.generatedFrom === 'supabase' || signal.scoredOn === 'daily');
  return data.signals
    .filter((signal) => realRead(signal) && Number.isFinite(signal.priceChange1d) && signal.priceChange1d !== 0)
    .sort((a, b) => Math.abs(b.priceChange1d) - Math.abs(a.priceChange1d))
    .slice(0, 3);
}

const SAMPLE_AWARD_IDS = new Set(GOV_AWARDS.map(({ id }) => id));

const THEME_STAGES: Record<ThemeMaturity, HelpTerm> = {
  early: { term: 'Early', what: 'The theme is taking shape and evidence is still limited.' },
  emerging: { term: 'Emerging', what: 'The first signs of adoption or investment are visible.' },
  accelerating: { term: 'Accelerating', what: 'Evidence of adoption and investment is building.' },
  crowded: { term: 'Crowded', what: 'Many investors already favour the theme, leaving it more exposed if sentiment turns.' },
  'bubble-risk': { term: 'Bubble risk', what: 'Expectations may have run ahead of the evidence.' },
  cooling: { term: 'Cooling', what: 'Interest and investment are slowing.' },
};

/** The one small line under the widgets: that this is research, and the link to how it works. */
export function HomeFootLink() {
  return (
    <div className="px-1 pt-1">
      <SourceLine />
    </div>
  );
}

export interface SimpleHomeProps {
  data: DashboardData;
  awards: GovAward[];
  awardsSource: GovAwardsProvenance;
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
  const setups = topSetups(data);
  const movers = topMovers(data);
  const awardCheckDate = awardsFetchedAt && (awardsSource === 'live' || awardsSource === 'none')
    ? awardDate(awardsFetchedAt)
    : null;
  const latestAwards = [...awards]
    .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
    .slice(0, 3);

  return [
    {
      id: 'book',
      node: (
        <SimpleSection title="Your book" icon={Briefcase} href="/portfolio" linkLabel="Open portfolio">
          <CardErrorBoundary><SimpleBook data={data} /></CardErrorBoundary>
        </SimpleSection>
      ),
    },
    {
      id: 'watching',
      node: (
        <SimpleSection title="Names you watch" icon={Eye} href="/watchlist" linkLabel="Open watchlist">
          <CardErrorBoundary><SimpleWatching data={data} /></CardErrorBoundary>
        </SimpleSection>
      ),
    },
    {
      id: 'setups',
      node: (
        <SimpleSection
          title="Setups turning up"
          icon={Target}
          group="research"
          href="/radar"
          linkLabel="Open radar"
          label={setups.some((signal) => signal.sample) ? <DataLabel kind="sample" phrase="Some scores are examples, not today's" /> : null}
        >
          {data.unavailable ? (
            <SimpleEmpty>Scores are unavailable just now. Lyra shows nothing here rather than old ones.</SimpleEmpty>
          ) : setups.length === 0 ? (
            <SimpleEmpty>No name is setting up right now. The radar shows every name Lyra scores and how close each one is.</SimpleEmpty>
          ) : (
            <ul>
              {setups.map((signal) => (
                <TickerRow
                  key={signal.symbol}
                  symbol={signal.symbol}
                  company={signal.companyName}
                  score={signal.score}
                  word
                  note={<AsOfMark open={signal.priceFinal === false} scoredThrough={signal.scoredThrough} />}
                  href={`/tickers/${signal.symbol}`}
                  prefetch={false}
                />
              ))}
            </ul>
          )}
        </SimpleSection>
      ),
    },
    {
      // With no real move to show there is no card at all: an empty box only said it was empty.
      id: 'movers',
      node: movers.length === 0 ? null : (
        <SimpleSection
          title="What moved"
          icon={ArrowUpDown}
          group="discover"
          sub={movers.some((signal) => signal.priceFinal === false) ? 'Moving in the session now' : 'Move to the last close'}
          href="/radar"
          linkLabel="Open radar"
        >
          <ul data-movers>
            {movers.map((signal) => (
              <TickerRow
                key={signal.symbol}
                symbol={signal.symbol}
                company={signal.companyName}
                value={`${formatSignedNumber(signal.priceChange1d, 1)}%`}
                tone={signal.priceChange1d > 0 ? 'up' : 'down'}
                note={<AsOfMark open={signal.priceFinal === false} scoredThrough={signal.scoredThrough} />}
                href={`/tickers/${signal.symbol}`}
                prefetch={false}
              />
            ))}
          </ul>
        </SimpleSection>
      ),
    },
    {
      id: 'coming-up',
      node: (
        <SimpleSection title="Coming up" icon={CalendarDays} href="/calendar" linkLabel="Open calendar">
          {comingUpSlot ?? <p className="text-sm text-ink-2">Checking upcoming events…</p>}
        </SimpleSection>
      ),
    },
    { id: 'setup', node: <SimpleSetup status={setupStatus} /> },
    { id: 'economy', node: economySlot ?? null },
    {
      id: 'awards',
      node: (
        <SimpleSection
          title="Where government money went"
          icon={Landmark}
          group="discover"
          sub="K thousand, M million, B billion"
          href="/awards"
          linkLabel="All awards"
          label={
            awardsSource === 'live' || awardsSource === 'none' ? null : (
              <DataLabel kind="sample" phrase={awardsSource === 'mixed' ? 'Some of this is example data' : 'Example data'} />
            )
          }
        >
          {awardCheckDate && (
            <p className="mb-1 text-xs text-ink-2">USAspending check <time dateTime={awardsFetchedAt}>{awardCheckDate}</time></p>
          )}
          {latestAwards.length === 0 ? (
            <SimpleEmpty>No award records available.</SimpleEmpty>
          ) : (
            <ul className="divide-y divide-line/70">
              {latestAwards.map((award) => {
                const dateLabel = awardDate(award.date);
                const sample = awardsSource === 'sample' || (awardsSource === 'mixed' && SAMPLE_AWARD_IDS.has(award.id));
                return (
                  <li key={award.id} className="py-2.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 text-base font-medium leading-snug text-ink-title">
                        {nameCase(award.recipient)}
                      </span>
                      <span className="shrink-0 whitespace-nowrap font-mono text-base font-semibold tabular-nums text-accent">
                        {awardAmount(award)}
                      </span>
                    </div>
                    {/* The award's OWN description - what the money is actually for. The `why`
                        field is a templated sentence that reads identically on every row, so
                        five of them stacked up is noise, not information. */}
                    <p className="mt-0.5 break-words text-sm leading-snug text-ink-2">{sentenceCase(award.summary)}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">
                      <span>{award.agency}</span>
                      {sample ? <span>Example award</span> : <span>{award.source.name}</span>}
                      {dateLabel ? (
                        <>
                          <time dateTime={award.date}>{dateLabel}</time>
                          <span suppressHydrationWarning>{relativeTime(award.date)}</span>
                        </>
                      ) : <span>Award date unavailable</span>}
                      {award.tickers.length > 0 && (
                        <span className="font-mono font-semibold text-ink">{award.tickers.join(' ')}</span>
                      )}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </SimpleSection>
      ),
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
        >
          {govBackedCaps.length === 0 ? (
            <SimpleEmpty>
              No small-cap government backing in the research notes.
            </SimpleEmpty>
          ) : (
            <ul className="divide-y divide-line/70">
              {govBackedCaps.slice(0, 3).map((cap) => {
                const backer = cap.backing.sources.find((s) => s.kind === 'government');
                return (
                  <li key={cap.symbol}>
                    <Link
                      href={`/tickers/${cap.symbol}`}
                      className="-mx-1 block min-h-11 rounded px-1 py-2.5 transition hover:bg-panel/60"
                    >
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-mono text-base font-semibold text-ink">{cap.symbol}</span>
                        <span className="min-w-0 truncate text-sm text-ink-2">{cap.name}</span>
                        <span className="ml-auto shrink-0 text-xs text-ink-2">
                          {cap.themeEmoji} {cap.themeName}
                        </span>
                      </div>
                      {/* The backing evidence itself - a real, specific award or programme.
                          The lifecycle engine's whyNow line is templated and reads the same
                          on every row, so it is left to the /small-caps page. */}
                      {backer ? (
                        <p className="mt-1 break-words text-sm leading-snug text-ink-2">
                          <span className="font-medium text-ink">{backer.name}</span>
                          {backer.detail ? ` - ${backer.detail}` : ''}
                        </p>
                      ) : (
                        <p className="mt-1 text-sm leading-snug text-ink-2">{cap.whyNow}</p>
                      )}
                    </Link>
                  </li>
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
        >
          {themes.length === 0 ? (
            <SimpleEmpty>No themes on file.</SimpleEmpty>
          ) : (
            <ul className="divide-y divide-line/70">
              {themes.slice(0, 3).map((theme) => (
                <li key={theme.slug}>
                  <Link
                    href={`/themes/${theme.slug}`}
                    className="-mx-1 flex min-h-11 items-start gap-2.5 rounded px-1 py-2.5 transition hover:bg-panel/60"
                  >
                    <span className="mt-0.5 shrink-0 text-base leading-none" aria-hidden>
                      {theme.emoji}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="text-base font-medium text-ink-title">{theme.name}</span>
                        <span className="text-xs text-ink-2">{THEME_STAGES[theme.maturity].term}</span>
                        <span className="ml-auto font-mono text-xs tabular-nums text-ink-2">
                          {(theme.momentum + theme.capitalFlow) / 2}/100
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate text-sm leading-snug text-ink-2">{theme.thesis}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </SimpleSection>
      ),
    },
  ];
}
