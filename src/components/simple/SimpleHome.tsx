import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import type { DashboardData } from '@/types/scanner';
import type { IntelligenceItem } from '@/lib/intelligence';
import type { GovAward } from '@/lib/gov-awards';
import type { GovAwardsProvenance } from '@/lib/ingestion/usaspending';
import type { LifecycleCandidate } from '@/lib/small-cap-lifecycle';
import type { Theme } from '@/lib/world-radar';
import type { SetupStatus } from '@/lib/setup-status';
import { formatNumber, relativeTime, statusLabel } from '@/lib/format';
import { SimpleSection, SimpleEmpty } from '@/components/simple/SimpleSection';
import { DataLabel } from '@/components/phone/DataLabel';
import { MarketStoryCard } from '@/components/market-story/MarketStoryCard';
import { ListRow } from '@/components/phone/ListRow';
import { TickerLogo } from '@/components/TickerLogo';
import { awardAmount, awardDate, nameCase, sentenceCase } from '@/components/simple/award-text';
import { SimpleBook } from '@/components/simple/SimpleBook';
import { SimpleWatching } from '@/components/simple/SimpleWatching';
import { SimpleSetup } from '@/components/simple/SimpleSetup';
import { AlertsMutedNotice } from '@/components/simple/AlertsMutedNotice';
import { SourceFavicon } from '@/components/SourceFavicon';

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
 * Order (audit V4-013): what Lyra is for comes first - the names turning up - then the reader's own
 * book and the names they watch (audit V5-027). Setup is one line until opened. Type and tap targets follow the phone standard.
 */

/** The names setting up now, strong setups first, then by score. A name with no signal is not one. */
function topSetups(data: DashboardData) {
  const rank = (status: string) => (status === 'strong_setup' ? 0 : 1);
  return data.signals
    .filter((signal) => (signal.status === 'strong_setup' || signal.status === 'watchlist_setup') && Number.isFinite(signal.score))
    .sort((a, b) => rank(a.status) - rank(b.status) || b.score - a.score)
    .slice(0, 3);
}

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
}

export function SimpleHome({
  data,
  news,
  newsSource,
  awards,
  awardsSource,
  govBackedCaps,
  themes,
  themeCount,
  setupStatus,
  economySlot,
}: SimpleHomeProps) {
  const isDemo = data.mode === 'demo';
  // Sample rows may only render on the demo tour (standing honesty rule).
  const showNews = newsSource === 'live' || isDemo;
  const shownNews = showNews ? news.slice(0, 3) : [];

  const setups = topSetups(data);

  return (
    <div className="mx-auto max-w-2xl space-y-3 pb-28 min-[1100px]:max-w-6xl xl:pb-6">
      {/* The page's one main heading (audit V4-154). Read out, not drawn: the bar already says Home. */}
      <h1 className="sr-only">Home</h1>
      <AlertsMutedNotice alerts={setupStatus.alerts} />
      <SimpleSetup status={setupStatus} />

      {/* Two columns from 1100px (audit V4-151): the book and the economy on the left, news and the rest on the right. */}
      <div className="space-y-3 min-[1100px]:grid min-[1100px]:grid-cols-2 min-[1100px]:items-start min-[1100px]:gap-3 min-[1100px]:space-y-0">
      <div data-column="book" className="min-w-0 space-y-3">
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
                href={`/tickers/${signal.symbol}`}
                leading={<TickerLogo symbol={signal.symbol} companyName={signal.companyName} size={24} />}
                title={
                  <>
                    <span className="font-mono font-semibold">{signal.symbol}</span> <span className="text-sm text-ink-2">{signal.companyName}</span>
                  </>
                }
                supportWraps
                support={`${statusLabel(signal.status)} - score ${formatNumber(signal.score, 0)}, RSI ${formatNumber(signal.rsi, 0)}`}
                figures={[{ figure: { kind: 'percent', value: signal.priceChange1d }, missing: 'No price today', label: 'Today', showLabel: true }]}
              />
            ))}
          </ul>
        )}
      </SimpleSection>

      <SimpleSection title="Your book" hint="What you own and how it is doing." href="/portfolio" linkLabel="Open portfolio">
        <SimpleBook data={data} />
      </SimpleSection>

      <SimpleSection title="Names you watch" hint="Each name on your watchlist: its price, today's move and how Lyra reads it." href="/watchlist" linkLabel="Open watchlist">
        <SimpleWatching data={data} />
      </SimpleSection>

      <AroundTheMarket id="market-today" title="The market today">
        <MarketStoryCard />
        {economySlot}
      </AroundTheMarket>
      </div>
      <div data-column="news" className="min-w-0 space-y-3">

      {(showNews || newsSource !== 'sample') && (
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

      <AroundTheMarket id="government-and-themes" title="Government money and themes">
      <SimpleSection
        title="Where government money went"
        hint="Awarded contracts and grants - public record, straight from the source."
        href="/awards"
        linkLabel="All awards"
        label={
          awardsSource === 'live' || awardsSource === 'none' ? null : (
            <DataLabel kind="sample" phrase={awardsSource === 'mixed' ? 'Some of this is example data' : 'Example data'} />
          )
        }
      >
        {awards.length === 0 ? (
          <SimpleEmpty>No awards on file yet. Nothing is shown rather than an invented one.</SimpleEmpty>
        ) : (
          <ul className="divide-y divide-line/70">
            {awards.slice(0, 3).map((award) => (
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
                <p className="mt-0.5 line-clamp-2 text-sm leading-snug text-ink-2">{sentenceCase(award.summary)}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">
                  <span>{award.agency}</span>
                  {awardDate(award.date) && <span>{awardDate(award.date)}</span>}
                  {award.tickers.length > 0 && (
                    <span className="font-mono font-semibold text-ink">{award.tickers.join(' ')}</span>
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
      </SimpleSection>

      <SimpleSection
        title="Small caps riding that money"
        hint="Smaller names with a government body already backing them."
        href="/small-caps"
        linkLabel="All small caps"
      >
        {govBackedCaps.length === 0 ? (
          <SimpleEmpty>
            No small cap currently shows government backing on record. Nothing is listed rather than
            stretching the definition to fill the block.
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
                      <p className="mt-1 line-clamp-2 text-sm leading-snug text-ink-2">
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
        hint="Research themes, strongest first. Analyst-scored - updated with content releases, not with the market tick."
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
                      <span className="whitespace-nowrap text-xs uppercase tracking-[0.1em] text-ink-2">{theme.maturity}</span>
                    </span>
                    <span className="mt-0.5 block text-sm leading-snug text-ink-2">{theme.thesis}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </SimpleSection>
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
