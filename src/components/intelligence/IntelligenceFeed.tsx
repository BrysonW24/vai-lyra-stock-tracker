'use client';

import { HeadlineFigure } from '@/components/ScreenKit';
import { TickerLogo } from '@/components/TickerLogo';
import { Chips } from '@/components/ScreenKitForms';
import { useBookSymbols } from '@/components/briefing/useDeviceSymbols';
import type { BriefingBook } from '@/lib/updates/book';

import { useState, useMemo } from 'react';
import { ChevronDown, ChevronUp, TrendingUp } from 'lucide-react';
import type { IntelligenceItem, IntelligenceCategory, Sentiment, Relevance, TickerHype } from '@/lib/intelligence';
import { filterIntelligenceFeed, sortIntelligenceFeed } from '@/lib/intelligence';
import { SourceFavicon } from '@/components/SourceFavicon';
import { SourceLink } from '@/components/SourceLink';
import { DataSourceBanner } from '@/components/DataSourceBanner';
import { trendArrow } from '@/lib/format';
import { useRelativeTime } from '@/lib/use-relative-time';
import { pageTitleClass } from '@/lib/ui';

interface IntelligenceFeedProps {
  book?: BriefingBook;
  feed: IntelligenceItem[];
  hypeMap: Record<string, TickerHype>;
  /** 'live' = worker rows; 'sample' = bundled illustrative feed. Drives the honesty banner. */
  source?: 'live' | 'sample';
  updatedAt?: string | null;
}

const STORIES_PER_PAGE = 20;

type FilterKey = 'ticker' | 'category' | 'sentiment' | 'relevance';

/**
 * IntelligenceFeed - dense client-side filterable market intelligence feed.
 */
export function IntelligenceFeed({ book, feed, hypeMap, source = 'sample', updatedAt = null }: IntelligenceFeedProps) {
  const ago = useRelativeTime();
  const symbols = useBookSymbols(book);
  const [tab, setTab] = useState('all');
  const canPersonalise = source === 'live' && symbols.length > 0;
  const scope = tab === 'mine' && !canPersonalise ? 'all' : tab;
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // A long read opens on the newest stories; the rest is one tap away, so the page is not a mile long.
  const [shown, setShown] = useState(STORIES_PER_PAGE);
  // Mobile: the four filter groups folded a full screen of chips above the feed -
  // collapsed by default behind a "Filters (n)" toggle; sm+ always shows them.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<{
    ticker?: string;
    category?: IntelligenceCategory;
    sentiment?: Sentiment;
    relevance?: Relevance;
  }>({});

  // Compute top hype tickers
  const topHypeTickers = useMemo(() => {
    return Object.values(hypeMap)
      .sort((a, b) => b.hypeScore - a.hypeScore)
      .slice(0, 5);
  }, [hypeMap]);

  // Filter and sort
  const filtered = useMemo(() => {
    const f = filterIntelligenceFeed(feed, filters);
    return sortIntelligenceFeed(scope === 'mine' ? f.filter((item) => item.tickers.some((t) => symbols.includes(t))) : f);
  }, [feed, filters, scope, symbols]);

  // Unique categories for filter
  const categories = useMemo(
    () => Array.from(new Set(feed.map((item) => item.category))).sort(),
    [feed],
  );

  // Build unique tickers
  const allTickers = useMemo(
    () => Array.from(new Set(feed.flatMap((item) => item.tickers))).sort(),
    [feed],
  );

  const toggleFilter = (key: FilterKey, value: string | undefined) => {
    setShown(STORIES_PER_PAGE);
    setFilters((prev) => ({
      ...prev,
      [key]: prev[key as keyof typeof prev] === value ? undefined : (value as never),
    }));
  };

  const clearFilters = () => {
    setShown(STORIES_PER_PAGE);
    setFilters({});
  };

  // Sentiment and relevance badges - status colours carry meaning (positive/neutral/negative).
  const sentimentColour = {
    positive: 'border-positive/40 bg-positive-tint text-positive',
    neutral: 'border-line-strong bg-panel text-ink-2',
    negative: 'border-negative/40 bg-negative/10 text-negative',
  };

  const relevanceColour = {
    high: 'border-positive/40 bg-positive-tint text-positive',
    medium: 'border-accent-border bg-accent-tint text-accent',
    low: 'border-line-strong bg-panel text-ink-3',
  };

  return (
    <div className="space-y-3 pb-20 md:pb-0">
      <DataSourceBanner
        source={source}
        updatedAt={updatedAt}
        sampleLabel="the headlines, sources, and hype scores below are representative examples of the feed's shape."
        liveLabel="ticker-tagged market and company news as last synced."
      />

      <HeadlineFigure label="Stories in this read" value={String(feed.length)}
        note={`${feed.filter((item) => item.tickers.length).length} tagged to companies`} />
      <Chips label="Stories" value={scope} options={[
        {value: 'all', label: 'All'},
        ...(canPersonalise ? [{value:'mine', label:'Your names'}] : []),
        {value:'talked', label:'Most talked about'},
      ]} onChange={(value) => { setTab(value); clearFilters(); setShown(STORIES_PER_PAGE); setExpandedId(null); }} />
      {(scope === 'talked' || (scope === 'all' && !topHypeTickers.length)) && (
        <section className="terminal-panel rounded-panel p-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="text-blue-info" size={18} />
            <h2 className="text-body font-semibold text-ink">Most talked about</h2>
          </div>
          <p className="mt-1 text-xs text-ink-3">Hype meter · news attention out of 100</p>
          {/* A live feed with no hype rows means the hype computation has not run -
              say so rather than substituting the demo map (2026-08-14 audit). */}
          {topHypeTickers.length === 0 && (
            <p className="mt-3 text-xs text-ink-3">
              Hype scores have not been computed yet, so nothing is shown rather than sample values.
            </p>
          )}
          <div className="mt-3 space-y-2">
            {topHypeTickers.map((ticker) => (
              <button key={ticker.ticker} type="button"
                onClick={() => { setTab('all'); toggleFilter('ticker', ticker.ticker); }}
                aria-pressed={filters.ticker === ticker.ticker}
                className="flex min-h-11 w-full items-center gap-3 border-b border-line py-2 text-left last:border-0 aria-pressed:bg-blue-tint">
                <TickerLogo symbol={ticker.ticker} size={32} />
                <span className="min-w-0 flex-1 text-body font-semibold text-ink">{ticker.ticker}</span>
                <span className="text-right">
                  <span className="block font-mono text-body font-semibold text-ink">{ticker.hypeScore}</span>
                  <span className="block text-xs text-ink-3">{ticker.recentCount} recent</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {scope !== 'talked' && (
        <>
          {/* Filter bar */}
          <section className="terminal-panel rounded-panel p-3">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                aria-expanded={filtersOpen}
                className="flex min-h-[44px] items-center gap-1.5 text-sm font-semibold uppercase tracking-[0.14em] text-ink-title sm:pointer-events-none sm:min-h-0"
              >
                Filters
                {(() => {
                  const active = Object.values(filters).filter((v) => v !== undefined).length;
                  return active > 0 ? <span className="font-mono text-xs text-accent">({active})</span> : null;
                })()}
                <ChevronDown size={13} className={`text-ink-3 transition-transform sm:hidden ${filtersOpen ? 'rotate-180' : ''}`} />
              </button>
              {Object.values(filters).some((v) => v !== undefined) && (
                <button
                  onClick={clearFilters}
                  className="min-h-[44px] text-xs text-accent transition hover:text-ink sm:min-h-0"
                >
                  Clear all
                </button>
              )}
            </div>

            <div className={`mt-3 space-y-3 ${filtersOpen ? '' : 'hidden sm:block'}`}>
              {/* Ticker filter */}
              <div>
                <p className="mb-2 text-xs uppercase tracking-[0.1em] text-ink-2">Ticker</p>
                <div className="flex flex-wrap gap-2">
                  {allTickers.map((ticker) => (
                    <button
                      key={ticker}
                      onClick={() => toggleFilter('ticker', ticker)}
                      className={`inline-flex min-h-11 items-center rounded-full border px-3 font-mono text-xs transition ${
                        filters.ticker === ticker
                          ? 'border-accent-border bg-accent-tint text-accent'
                          : 'border-line bg-panel text-ink-2 hover:border-accent-border'
                      }`}
                    >
                      {ticker}
                    </button>
                  ))}
                </div>
              </div>

              {/* Category filter */}
              <div>
                <p className="mb-2 text-xs uppercase tracking-[0.1em] text-ink-2">Category</p>
                <div className="flex flex-wrap gap-2">
                  {categories.map((category) => (
                    <button
                      key={category}
                      onClick={() => toggleFilter('category', category)}
                      className={`inline-flex min-h-11 items-center rounded-full border px-3 text-xs transition ${
                        filters.category === category
                          ? 'border-accent-border bg-accent-tint text-accent'
                          : 'border-line bg-panel text-ink-2 hover:border-accent-border'
                      }`}
                    >
                      {category}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sentiment filter */}
              <div>
                <p className="mb-2 text-xs uppercase tracking-[0.1em] text-ink-2">Sentiment</p>
                <div className="flex flex-wrap gap-2">
                  {(['positive', 'neutral', 'negative'] as const).map((sentiment) => (
                    <button
                      key={sentiment}
                      onClick={() => toggleFilter('sentiment', sentiment)}
                      className={`inline-flex min-h-11 items-center rounded-full border px-3 text-xs capitalize transition ${
                        filters.sentiment === sentiment
                          ? sentimentColour[sentiment]
                          : 'border-line bg-panel text-ink-2 hover:border-line-strong'
                      }`}
                    >
                      {sentiment}
                    </button>
                  ))}
                </div>
              </div>

              {/* Relevance filter */}
              <div>
                <p className="mb-2 text-xs uppercase tracking-[0.1em] text-ink-2">Relevance</p>
                <div className="flex flex-wrap gap-2">
                  {(['high', 'medium', 'low'] as const).map((relevance) => (
                    <button
                      key={relevance}
                      onClick={() => toggleFilter('relevance', relevance)}
                      className={`inline-flex min-h-11 items-center rounded-full border px-3 text-xs capitalize transition ${
                        filters.relevance === relevance
                          ? relevanceColour[relevance]
                          : 'border-line bg-panel text-ink-2 hover:border-line-strong'
                      }`}
                    >
                      {relevance}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Intelligence feed */}
          <section className="terminal-panel rounded-panel">
            <div className="border-b border-line px-3 py-3">
              <h2 className={pageTitleClass}>
                Intelligence ({filtered.length})
              </h2>
              {filters.ticker && <p className="mt-1 text-sub text-ink-2">{filters.ticker}</p>}
            </div>

            <div className="divide-y divide-line">
              {filtered.length === 0 ? (
                <div className="px-3 py-6 text-center">
                  <p className="text-sm text-ink-3">No items match your filters.</p>
                </div>
              ) : (
                filtered.slice(0, shown).map((item) => {
                  const isExpanded = expandedId === item.id;
                  return (
                    <div key={item.id}>
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      className="w-full text-left transition hover:bg-ink/5"
                    >
                      {/* Compact row */}
                      <div className="flex flex-col gap-2 px-3 py-3 md:flex-row md:items-center md:gap-3">
                        {/* Source + tickers */}
                        <div className="flex min-w-0 items-center gap-2">
                          <SourceFavicon domain={item.sourceDomain} sourceName={item.sourceName} />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1">
                              {item.tickers.map((ticker) => (
                                <span key={ticker} className="font-mono text-xs font-semibold text-accent">
                                  {ticker}
                                </span>
                              ))}
                              <span className="text-xs text-ink-3">•</span>
                              <span className="text-xs text-ink-2">{item.sourceName}</span>
                            </div>
                          </div>
                        </div>

                        {/* Category chip */}
                        <div className="hidden gap-2 lg:flex lg:items-center">
                          <span className="inline-block rounded-full border border-line px-2 py-1 text-xs text-ink-3">
                            {item.category}
                          </span>
                        </div>

                        {/* Headline (full - wraps so it's readable) + when (mobile, where the
                            right-side timestamp is hidden) so it's never undated. */}
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] leading-snug text-ink">{item.headline}</p>
                          <p className="mt-0.5 font-mono text-xs text-ink-3 sm:hidden">{ago(item.publishedAt)}</p>
                        </div>

                        {/* Sentiment dot (xs: was a dead breakpoint - no xs screen exists
                            in the Tailwind config, so this stayed permanently hidden) */}
                        <div className="hidden gap-2 sm:flex sm:items-center">
                          <div
                            className={`h-2 w-2 rounded-full ${
                              item.sentiment === 'positive'
                                ? 'bg-positive'
                                : item.sentiment === 'negative'
                                  ? 'bg-negative'
                                  : 'bg-ink-2'
                            }`}
                            title={item.sentiment}
                          />
                        </div>

                        {/* Relevance badge */}
                        <div className="hidden gap-2 sm:flex sm:items-center">
                          <span className={`rounded-full border px-2 py-1 text-xs ${relevanceColour[item.relevance]}`}>
                            {item.relevance}
                          </span>
                        </div>

                        {/* Hype arrow */}
                        <div className="hidden gap-1 text-accent lg:flex lg:items-center">
                          <span className="text-xs">{trendArrow(item.hypeImpact === 'rising' ? 1 : item.hypeImpact === 'cooling' ? -1 : 0)}</span>
                        </div>

                        {/* Relative time */}
                        <div className="hidden gap-2 sm:flex sm:items-center">
                          <span className="min-w-24 whitespace-nowrap text-right text-xs text-ink-3">{ago(item.publishedAt)}</span>
                        </div>

                        {/* Expand toggle */}
                        <div className="flex items-center justify-end">
                          {isExpanded ? (
                            <ChevronUp size={16} className="text-accent" />
                          ) : (
                            <ChevronDown size={16} className="text-ink-3" />
                          )}
                        </div>
                      </div>

                      {/* Expanded row */}
                      {isExpanded && (
                        <div className="border-t border-line bg-chrome px-3 py-3">
                          <div className="grid gap-3 md:grid-cols-2">
                            {/* Summary */}
                            <div>
                              <p className="text-xs uppercase tracking-[0.1em] text-ink-2">Summary</p>
                              <p className="mt-2 text-sm leading-5 text-ink-title">{item.summary}</p>
                            </div>

                            {/* Metadata - StatCell grid */}
                            <div className="grid grid-cols-2 gap-1.5">
                              <div className="rounded-cell bg-well p-2">
                                <p className="text-xs uppercase tracking-[0.1em] text-ink-3">Source type</p>
                                <p className="mt-1 text-xs text-ink">{item.sourceType.replaceAll('_', ' ')}</p>
                              </div>
                              <div className="rounded-cell bg-well p-2">
                                <p className="text-xs uppercase tracking-[0.1em] text-ink-3">Sentiment</p>
                                <p className={`mt-1 text-xs capitalize ${
                                  item.sentiment === 'positive' ? 'text-positive' : item.sentiment === 'negative' ? 'text-negative' : 'text-ink-2'
                                }`}>
                                  {item.sentiment}
                                </p>
                              </div>
                              {/* Only authored sample items carry a confidence - live rows have
                                  no per-item scoring yet, so the cell says so instead of dressing
                                  a constant as a measurement (2026-08-14 audit). */}
                              <div className="rounded-cell bg-well p-2">
                                <p className="text-xs uppercase tracking-[0.1em] text-ink-3">Confidence</p>
                                <p className={`mt-1 text-xs ${item.confidence ? 'text-ink' : 'text-ink-3'}`}>{item.confidence ?? 'not scored'}</p>
                              </div>
                              <div className="rounded-cell bg-well p-2">
                                <p className="text-xs uppercase tracking-[0.1em] text-ink-3">Hype impact</p>
                                <div className="mt-1 flex items-center gap-1">
                                  <span className="text-xs text-accent">{trendArrow(item.hypeImpact === 'rising' ? 1 : item.hypeImpact === 'cooling' ? -1 : 0)}</span>
                                  <span className="text-xs text-ink">{item.hypeImpact}</span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </button>
                    {source === 'live' && <div className="px-3 pb-2"><SourceLink name={item.sourceName} href={item.sourceUrl} readAt={item.sourceReadAt} /></div>}
                    </div>
                  );
                })
              )}
            </div>
            {filtered.length > shown && (
              <div className="border-t border-line p-3">
                <button type="button" onClick={() => setShown((n) => n + STORIES_PER_PAGE)}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-control border border-line-strong bg-panel text-sm font-semibold text-ink-2">
                  Show {Math.min(STORIES_PER_PAGE, filtered.length - shown)} more
                  <span className="ml-1 font-normal text-ink-3">· {filtered.length - shown} not shown</span>
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
