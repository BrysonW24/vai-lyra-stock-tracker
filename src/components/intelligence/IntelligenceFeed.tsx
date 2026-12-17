'use client';

import { Action, GroupLabel, HeadlineFigure, IconTile, ListCard, Notice, SourceLine } from '@/components/ScreenKit';
import { TickerLogo } from '@/components/TickerLogo';
import { Chips } from '@/components/ScreenKitForms';
import { useBookSymbols } from '@/components/briefing/useDeviceSymbols';
import type { BriefingBook } from '@/lib/updates/book';

import { useState, useMemo } from 'react';
import { ChevronDown, ChevronUp, Newspaper } from 'lucide-react';
import type { IntelligenceItem, IntelligenceCategory, Sentiment, Relevance, TickerHype } from '@/lib/intelligence';
import { filterIntelligenceFeed, sortIntelligenceFeed } from '@/lib/intelligence';
import { SourceLink } from '@/components/SourceLink';
import { useRelativeTime } from '@/lib/use-relative-time';
import { clockIn } from '@/lib/timezone';
import { DEFAULT_DAY_ZONE, localDayIso } from '@/lib/local-day';

interface IntelligenceFeedProps {
  book?: BriefingBook;
  feed: IntelligenceItem[];
  hypeMap: Record<string, TickerHype>;
  /** 'live' = worker rows; 'sample' = bundled illustrative feed. Drives the honesty banner. */
  source?: 'live' | 'sample';
  updatedAt?: string | null;
  /** The reader's saved zone, read on the server; Sydney when none. */
  zone?: string | null;
}

const STORIES_PER_PAGE = 20;
const NAMES_AT_FIRST = 5;
const STALE_AFTER_MS = 24 * 3_600_000;

/** A day is a calendar day in the reader's zone; its name is read at noon UTC so no zone moves it. */
const DAY = new Intl.DateTimeFormat('en-AU', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayName = (key: string) => DAY.format(new Date(`${key}T12:00:00Z`));
/** When a story came out, in the reader's own zone: "9:30 am". Empty when the time cannot be read. */
const timeOf = (stamp: string, zone: string): string => {
  const at = new Date(stamp);
  if (!Number.isFinite(at.getTime())) return '';
  try {
    return clockIn(at, zone);
  } catch {
    return '';
  }
};

type FilterKey = 'ticker' | 'category' | 'sentiment' | 'relevance';

/**
 * IntelligenceFeed - dense client-side filterable market intelligence feed.
 */
export function IntelligenceFeed({ book, feed, hypeMap, source = 'sample', updatedAt = null, zone = DEFAULT_DAY_ZONE }: IntelligenceFeedProps) {
  const ago = useRelativeTime();
  const symbols = useBookSymbols(book);
  const [tab, setTab] = useState('all');
  const canPersonalise = source === 'live' && symbols.length > 0;
  const scope = tab === 'mine' && !canPersonalise ? 'all' : tab;
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // A long read opens on the newest stories; the rest is one tap away, so the page is not a mile long.
  const [shown, setShown] = useState(STORIES_PER_PAGE);
  const [showAllNames, setShowAllNames] = useState<string | null>(null);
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
      .sort((a, b) => b.recentCount - a.recentCount || a.ticker.localeCompare(b.ticker))
      .slice(0, 5);
  }, [hypeMap]);

  // Filter and sort
  const filtered = useMemo(() => {
    const f = filterIntelligenceFeed(feed, filters);
    const own = scope === 'mine' ? f.filter((item) => item.tickers.some((t) => symbols.includes(t))) : f;
    // Newest day first (in the reader's zone) so day headings run in order and today is never behind Show older;
    // relevance only breaks ties within a day.
    return sortIntelligenceFeed([...own]).sort((a, b) => {
      const day = localDayIso(new Date(b.publishedAt), zone).localeCompare(localDayIso(new Date(a.publishedAt), zone));
      return day !== 0 ? day : 0;
    });
  }, [feed, filters, scope, symbols, zone]);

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

  const stale = source === 'live' && updatedAt !== null && Date.now() - Date.parse(updatedAt) > STALE_AFTER_MS;
  const hypeNames = scope === 'talked' ? topHypeTickers : topHypeTickers.slice(0, 3);
  const activeFilters = Object.values(filters).filter((v) => v !== undefined).length;
  const visibleRows = filtered.slice(0, shown);
  const days = new Map<string, typeof visibleRows>();
  for (const item of visibleRows) {
    const key = localDayIso(new Date(item.publishedAt), zone);
    days.set(key, [...(days.get(key) ?? []), item]);
  }
  // The counts come from one news read (not the 120 stories below): high and medium relevance stories it matched to each name.
  const countedAt = Object.values(hypeMap).map((t) => t.computedAt ?? '').filter(Boolean).sort().at(-1);
  const storyDays = feed.map((item) => Date.parse(item.publishedAt)).filter((t) => Number.isFinite(t)).sort((a, b) => a - b);
  const dayOf = (t: number) => dayName(localDayIso(new Date(t), zone)).replace(/^\w+ /, '');
  const storySpan = storyDays.length ? (dayOf(storyDays[0]) === dayOf(storyDays[storyDays.length - 1]) ? dayOf(storyDays[0]) : `${dayOf(storyDays[0])} to ${dayOf(storyDays[storyDays.length - 1])}`) : '';
  const countsLine = `Relevant stories in the last news read${countedAt ? ` (${dayName(localDayIso(new Date(countedAt), zone)).replace(/^\w+ /, '')})` : ''}, covering 7 days, so a name can have more than the newest stories listed below`;
  const talkedCard = hypeNames.length > 0 && (
    <>
      <GroupLabel>Most talked about</GroupLabel>
      <ListCard label="Most talked about names">
        {hypeNames.map((ticker) => (
          <li key={ticker.ticker} className="border-b border-line last:border-b-0">
            <button type="button" aria-pressed={filters.ticker === ticker.ticker}
              onClick={() => { setTab('all'); setShown(STORIES_PER_PAGE); toggleFilter('ticker', ticker.ticker); }}
              className="flex min-h-[52px] w-full items-center gap-3 py-2 text-left aria-pressed:bg-blue-tint">
              <TickerLogo symbol={ticker.ticker} size={36} />
              <span className="min-w-0 flex-1 truncate text-body font-semibold text-ink">{ticker.ticker}</span>
              <span className="shrink-0 text-right">
                <span className="block font-mono text-body font-semibold text-ink">{ticker.recentCount}</span>
                <span className="block text-xs text-ink-3">{ticker.recentCount === 1 ? 'story' : 'stories'}, 7 days</span>
              </span>
            </button>
          </li>
        ))}
      </ListCard>
      <p className="text-xs text-ink-3">{countsLine}</p>
    </>
  );

  return (
    <div className="space-y-3 pb-20 md:pb-0">
      {source === 'sample' ? (
        <Notice kind="caution" headline="Sample headlines." lines={['Not real news.', 'Illustrative examples, shown only because no live feed is set up here.']} />
      ) : stale ? (
        <Notice kind="caution" headline={`News as of ${ago(updatedAt)}.`} lines={[`Last read ${dayName(localDayIso(new Date(updatedAt!), zone)).replace(/^\w+ /, '')}.`]} />
      ) : null}

      <section className="terminal-panel rounded-panel p-4" aria-label="Stories in this read">
        <HeadlineFigure label="Stories loaded below" value={String(feed.length)}
          note={[
            storySpan ? `The newest ${feed.length}, from ${storySpan}` : `The newest ${feed.length}`,
            `${feed.filter((item) => item.tickers.length).length} tagged to the names in them`,
            'Not the per-name counts, which cover 7 days',
          ].join('; ')} />
      </section>
      <Chips label="Stories" value={scope} options={[
        {value: 'all', label: 'All'},
        ...(canPersonalise ? [{value:'mine', label:'Your names'}] : []),
        {value:'talked', label:'Most talked about'},
      ]} onChange={(value) => { setTab(value); clearFilters(); setShown(STORIES_PER_PAGE); setExpandedId(null); }} />

      {(scope === 'talked' || scope === 'all') && !hypeNames.length && (
        <p className="text-sub text-ink-2">Story counts have not been computed yet, so nothing is shown rather than sample values.</p>
      )}
      {scope !== 'mine' && talkedCard}

      {scope !== 'talked' && (
        <>
          <div>
            <button type="button" onClick={() => setFiltersOpen((v) => !v)} aria-expanded={filtersOpen}
              className="inline-flex min-h-11 items-center gap-1.5 text-sub font-semibold text-ink-2">
              Filters{activeFilters > 0 ? ` (${activeFilters})` : ''}
              <ChevronDown aria-hidden size={14} className={`transition-transform ${filtersOpen ? 'rotate-180' : ''}`} />
            </button>
            {activeFilters > 0 && (
              <button type="button" onClick={clearFilters} className="ml-3 inline-flex min-h-11 items-center text-sub text-blue-info underline underline-offset-2">Clear all</button>
            )}
            {filtersOpen && (
              <div className="mt-1 space-y-3 terminal-panel rounded-panel p-3">
                {([
                  ['ticker', 'Name', allTickers],
                  ['category', 'Category', categories],
                  ['sentiment', 'Sentiment', ['positive', 'neutral', 'negative']],
                  ['relevance', 'Relevance', ['high', 'medium', 'low']],
                ] as [FilterKey, string, string[]][]).map(([key, label, values]) => (
                  <div key={key}>
                    <p className="mb-2 text-xs uppercase tracking-[0.1em] text-ink-2">{label}</p>
                    <div className="flex flex-wrap gap-2">
                      {values.map((value) => (
                        <button key={value} type="button" aria-pressed={filters[key] === value}
                          onClick={() => toggleFilter(key, value)}
                          className={`inline-flex min-h-11 items-center rounded-full border px-3 text-sub capitalize transition ${
                            filters[key] === value ? 'border-transparent bg-blue-tint font-semibold text-blue-info' : 'border-line-strong bg-panel text-ink-2'}`}>
                          {value}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {filtered.length === 0 ? (
            <p className="text-sub text-ink-2">No items match your filters.</p>
          ) : (
            Array.from(days, ([day, items]) => (
              <section key={day} className="space-y-2" aria-label={dayName(day)}>
                <GroupLabel>{dayName(day)}</GroupLabel>
                <ul className="terminal-panel rounded-panel px-4">
                  {items.map((item) => {
                    const open = expandedId === item.id;
                    const names = item.tickers;
                    return (
                      <li key={item.id} className="border-b border-line last:border-b-0">
                        <button type="button" aria-expanded={open} onClick={() => setExpandedId(open ? null : item.id)}
                          className="flex min-h-[52px] w-full items-center gap-3 py-2 text-left">
                          <IconTile icon={Newspaper} group="research" row />
                          <span className="min-w-0 flex-1">
                            <span className="line-clamp-2 text-body font-semibold leading-[1.3] text-ink">{item.headline}</span>
                            <span className="block truncate text-xs text-ink-3">
                              {[timeOf(item.publishedAt, zone ?? DEFAULT_DAY_ZONE), item.sourceName ?? ''].filter(Boolean).join(' · ')}{names.length ? ` · ${names.length} ${names.length === 1 ? 'name' : 'names'}` : ''}
                            </span>
                          </span>
                          {open ? <ChevronUp aria-hidden size={16} className="shrink-0 text-ink-3" /> : <ChevronDown aria-hidden size={16} className="shrink-0 text-ink-3" />}
                        </button>
                        {open && (
                          <div className="space-y-2 pb-3">
                            {item.summary && item.summary !== item.headline && <p className="text-sub text-ink-2">{item.summary}</p>}
                            <p className="text-xs text-ink-3">
                              {[`Sentiment: ${item.sentiment}`, `Relevance: ${item.relevance}`, `Category: ${item.category}`].join(' · ')}
                            </p>
                            {names.length > 0 && (
                              <>
                                <GroupLabel>Names in this story</GroupLabel>
                                <ul>
                                  {(showAllNames === item.id ? names : names.slice(0, NAMES_AT_FIRST)).map((symbol) => (
                                    <li key={symbol} className="border-b border-line last:border-b-0">
                                      <button type="button" aria-label={`Show only ${symbol}`}
                                        onClick={() => { setShown(STORIES_PER_PAGE); setExpandedId(null); toggleFilter('ticker', symbol); }}
                                        className="flex min-h-11 w-full items-center gap-3 py-1.5 text-left">
                                        <TickerLogo symbol={symbol} size={36} />
                                        <span className="flex-1 text-body font-semibold text-ink">{symbol}</span>
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                                {names.length > NAMES_AT_FIRST && showAllNames !== item.id && (
                                  <Action quiet wide onClick={() => setShowAllNames(item.id)}>Show all {names.length}</Action>
                                )}
                              </>
                            )}
                            {source === 'live' && <SourceLink name={item.sourceName} href={item.sourceUrl} readAt={item.sourceReadAt} className="w-full justify-center !text-sub" />}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
          {filtered.length > shown && (
            <Action quiet wide onClick={() => setShown((n) => n + STORIES_PER_PAGE)}>Show older</Action>
          )}
        </>
      )}
      <SourceLine source={`News${source === 'live' && updatedAt ? ` as of ${ago(updatedAt)}` : ''}, buzz counts news, not quality`} />
    </div>
  );
}
