import { AsOfMark } from '@/components/tickers/AsOfMark';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import type { DashboardData } from '@/types/scanner';
import type { IntelligenceItem } from '@/lib/intelligence';
import { GOV_AWARDS, type GovAward } from '@/lib/gov-awards';
import type { GovAwardsProvenance } from '@/lib/ingestion/usaspending';
import type { LifecycleCandidate } from '@/lib/small-cap-lifecycle';
import type { Theme, ThemeMaturity } from '@/lib/world-radar';
import type { SetupStatus } from '@/lib/setup-status';
import { formatNumber, relativeTime, statusLabel } from '@/lib/format';
import { SimpleSection, SimpleEmpty } from '@/components/simple/SimpleSection';
import { DataLabel } from '@/components/phone/DataLabel';
import { MarketStoryCard } from '@/components/market-story/MarketStoryCard';
import { ListRow } from '@/components/phone/ListRow';
import { TickerLogo } from '@/components/TickerLogo';
import { awardAmount, awardDate, nameCase, sentenceCase } from '@/components/simple/award-text';
import { SimpleBook } from '@/components/simple/SimpleBook';
import { CardErrorBoundary } from '@/components/CardErrorBoundary';
import { SimpleWatching } from '@/components/simple/SimpleWatching';
import { SimpleSetup } from '@/components/simple/SimpleSetup';
import { AlertsMutedNotice } from '@/components/simple/AlertsMutedNotice';
import { SourceFavicon } from '@/components/SourceFavicon';
import { HelpDrawer, type HelpTerm } from '@/components/education/HelpDrawer';
import { RsiFigureSource } from '@/components/RsiFigureSource';

/**
 * SIMPLE VIEW - the calm front door.
 *
 * Built to a founder brief (2026-09-09): portfolio, news, government money, the small
 * caps riding that money, and which themes are running. Links deeper, "but not, like,
 * too much overkill, no charts, nothing like that... no sliding information".
 *
 * So: no chart primitives, no carousels, no auto-rotating faces, no countdown timers,
 * one link per block. Every block obeys the standing sample-data rule - live rows render
 * as data, sample rows only on the demo tour under a label, and a live surface with no
 * feed says so instead of inventing one.
 *
 * Order: the reader's own names, what moved, then a dated event for a saved name.
 * Broader discovery is available under Explore more.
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

const LINK = 'inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-accent underline-offset-2 hover:underline';

/**
 * The lower modules (the market backdrop, government money, themes) sit in a fold that is closed on
 * arrival, so a new visitor's screen ends after their own names and one line on what moved (audit
 * V5-027, V5-045). Closed content stays in the page, so nothing is hidden from search or a screen reader.
 */
function AroundTheMarket({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <details data-fold={id} className="group overflow-hidden rounded-panel border border-line/70 bg-panel/40">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 [&::-webkit-details-marker]:hidden">
        <span className="text-base font-semibold text-ink-title">{title}</span>
        <ChevronDown size={16} aria-hidden className="shrink-0 text-ink-2 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-3 border-t border-line/70 p-3">{children}</div>
    </details>
  );
}

export interface SimpleHomeProps {
  data: DashboardData;
  news: IntelligenceItem[];
  newsSource: 'live' | 'sample' | 'unavailable';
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

export function SimpleHome({
  data,
  news,
  newsSource,
  awards,
  awardsSource,
  awardsFetchedAt,
  govBackedCaps,
  themes,
  themeCount,
  setupStatus,
  economySlot,
  comingUpSlot,
}: SimpleHomeProps) {
  const isDemo = data.mode === 'demo';
  // Sample rows may only render on the demo tour (standing honesty rule).
  // An empty live feed has no event to report on the first screen.
  const showNews = news.length > 0 && (newsSource === 'live' || isDemo);
  const shownNews = showNews ? news.slice(0, 3) : [];

  const setups = topSetups(data);
  const movers = showNews ? [] : topMovers(data);
  const awardCheckDate = awardsFetchedAt && (awardsSource === 'live' || awardsSource === 'none')
    ? awardDate(awardsFetchedAt)
    : null;
  const latestAwards = [...awards]
    .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
    .slice(0, 3);

  return (
    <div className="mx-auto max-w-2xl space-y-3 pb-28 min-[1100px]:max-w-6xl xl:pb-6">
      {/* The page's one main heading (audit V4-154). Read out, not drawn: the bar already says Home. */}
      <h1 className="sr-only">Home</h1>
      <AlertsMutedNotice alerts={setupStatus.alerts} />
      {/* Two columns from 1100px: own names on the left, news and the next event on the right. */}
      <div className="space-y-3 min-[1100px]:grid min-[1100px]:grid-cols-2 min-[1100px]:items-start min-[1100px]:gap-3 min-[1100px]:space-y-0">
      <div data-column="book" className="min-w-0 space-y-3">
      <SimpleSection title="Names you watch" hint="Each name on your watchlist: its price, today's move and how Lyra reads it." href="/watchlist" linkLabel="Open watchlist">
        <CardErrorBoundary><SimpleWatching data={data} /></CardErrorBoundary>
      </SimpleSection>

      <SimpleSection title="Your book" hint="What you own and how it is doing." href="/portfolio" linkLabel="Open portfolio">
        <CardErrorBoundary><SimpleBook data={data} /></CardErrorBoundary>
      </SimpleSection>

      </div>
      <div data-column="news" className="min-w-0 space-y-3">

      {showNews && (
      <SimpleSection
        title="What moved"
        hint="Headlines on the names and themes Lyra tracks."
        href="/intelligence"
        linkLabel="All news"
        label={showNews && newsSource === 'sample' ? <DataLabel kind="sample" phrase="Example headlines" /> : null}
      >
        {shownNews.length === 0 ? (
          <>
            <SimpleEmpty>
              {newsSource === 'unavailable'
                ? 'News is unavailable just now. Lyra shows nothing here rather than sample headlines.'
                : newsSource === 'live'
                  ? 'No headlines yet. New ones land here through the day as they are published.'
                  : 'The live news feed is not connected here, so Lyra shows no headlines rather than sample ones.'}
            </SimpleEmpty>
            <Link href="/wire" className={LINK}>
              Open Live Wire <ArrowRight size={14} aria-hidden />
            </Link>
          </>
        ) : (
          <ul className="divide-y divide-line/70">
            {shownNews.map((item) => (
              <li key={item.id} className="flex gap-2.5 py-2.5">
                <span className="mt-0.5 shrink-0">
                  <SourceFavicon domain={item.sourceDomain} sourceName={item.sourceName} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-base leading-snug text-ink-title">{item.headline}</span>
                  <span className="mt-0.5 block text-xs text-ink-2">
                    {item.tickers.length > 0 && (
                      <span className="font-mono font-semibold text-ink-2">{item.tickers.join(' ')} · </span>
                    )}
                    {item.sourceName} · {relativeTime(item.publishedAt)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </SimpleSection>
      )}

      {!showNews && movers.length > 0 && (
      <SimpleSection
        title="What moved"
        hint="The biggest moves today among the names Lyra scans, up or down."
        href="/radar"
        linkLabel="Open radar"
      >
        <ul className="-mx-3 divide-y divide-line/70" data-movers>
          {movers.map((signal) => (
            <ListRow
              key={signal.symbol}
              leading={<TickerLogo symbol={signal.symbol} companyName={signal.companyName} size={24} />}
              title={
                <Link prefetch={false} href={`/tickers/${signal.symbol}`} className="inline-flex min-h-11 items-center">
                  <span className="font-mono font-semibold">{signal.symbol}</span> <span className="text-sm text-ink-2">{signal.companyName}</span>
                </Link>
              }
              supportWraps
              support={<span className="inline-flex flex-wrap items-center gap-1">
                <span>{signal.priceFinal === false ? 'Moving in the session now' : 'Move to the last close'} <AsOfMark open={signal.priceFinal === false} scoredThrough={signal.scoredThrough} /></span>
              </span>}
              figures={[{ figure: { kind: 'percent', value: signal.priceChange1d }, missing: 'No price today', label: 'Today', showLabel: true }]}
            />
          ))}
        </ul>
      </SimpleSection>
      )}

      <SimpleSection title="Coming up" hint="The next dated event for a name in your book or watchlist." href="/calendar" linkLabel="Open calendar">
        {comingUpSlot ?? <p className="text-sm text-ink-2">Checking upcoming events…</p>}
      </SimpleSection>

      <AroundTheMarket id="more-on-home" title="Explore more">
        <SimpleSetup status={setupStatus} />
      <SimpleSection
        title="Setups turning up"
        hint="Beaten-down names showing an early turn, strongest first."
        href="/radar"
        linkLabel="Open radar"
        label={setups.some((signal) => signal.sample) ? <DataLabel kind="sample" phrase="Some scores are examples, not today's" /> : null}
      >
        {data.unavailable ? (
          <SimpleEmpty>Scores are unavailable just now. Lyra shows nothing here rather than old ones.</SimpleEmpty>
        ) : setups.length === 0 ? (
          <SimpleEmpty>No name is setting up right now. The radar shows every name Lyra scores and how close each one is.</SimpleEmpty>
        ) : (
          <ul className="-mx-3 divide-y divide-line/70">
            {setups.map((signal) => (
              <ListRow
                key={signal.symbol}
                leading={<TickerLogo symbol={signal.symbol} companyName={signal.companyName} size={24} />}
                title={
                  <Link prefetch={false} href={`/tickers/${signal.symbol}`} className="inline-flex min-h-11 items-center">
                    <span className="font-mono font-semibold">{signal.symbol}</span> <span className="text-sm text-ink-2">{signal.companyName}</span>
                  </Link>
                }
                supportWraps
                support={<span className="inline-flex flex-wrap items-center gap-1">
                  <span>{statusLabel(signal.status)} - score {formatNumber(signal.score, 0)}, RSI {formatNumber(signal.rsi, 0)} <AsOfMark open={signal.priceFinal === false} scoredThrough={signal.scoredThrough} /></span>
                  <RsiFigureSource signal={signal} solo={data.mode !== 'supabase'} />
                </span>}
                figures={[{ figure: { kind: 'percent', value: signal.priceChange1d }, missing: 'No price today', label: 'Today', showLabel: true }]}
              />
            ))}
          </ul>
        )}
      </SimpleSection>

      <AroundTheMarket id="market-today" title="The market today">
        <CardErrorBoundary><MarketStoryCard /></CardErrorBoundary>
        {economySlot}
      </AroundTheMarket>

      <AroundTheMarket id="government-and-themes" title="Government money and themes">
      <SimpleSection
        title="Where government money went"
        hint="Recent records for the companies Lyra tracks. K means thousand, M million and B billion."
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

      <SimpleSection
        title="Small caps with government backing"
        hint="Research notes on recorded awards and programmes, including older examples."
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

      <SimpleSection
        title="What is running right now"
        hint={themes.length > 0 ? 'The ranking averages two analyst scores out of 100, one for momentum and one for money flowing in. Scores change when the research is revised.' : undefined}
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
      </AroundTheMarket>
      </AroundTheMarket>
      </div>
      </div>

      <div className="px-1 pt-1">
        <Link
          href="/radar"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-2 transition hover:text-accent"
        >
          Explore everything Lyra tracks <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
    </div>
  );
}
