'use client';

import { Fragment, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Newspaper } from 'lucide-react';
import { Action, GroupLabel, HeadlineFigure, HeadlineRow, ListCard, Notice, SourceLine, TickerRow } from '@/components/ScreenKit';
import { Chips } from '@/components/ScreenKitForms';
import { useBookSymbols } from '@/components/briefing/useDeviceSymbols';
import { dayName, nameHref, namesWord, oneName, readWords, shortDay, storyHref } from '@/components/intelligence/story-words';
import type { BriefingBook } from '@/lib/updates/book';
import type { IntelligenceItem, TickerHype } from '@/lib/intelligence';
import { sortIntelligenceFeed } from '@/lib/intelligence';
import { useRelativeTime } from '@/lib/use-relative-time';
import { DEFAULT_DAY_ZONE, localDayIso } from '@/lib/local-day';

interface IntelligenceFeedProps {
  book?: BriefingBook;
  feed: IntelligenceItem[];
  hypeMap: Record<string, TickerHype>;
  /** 'live' = worker rows; 'sample' = bundled illustrative feed. Drives the honesty notice. */
  source?: 'live' | 'sample';
  updatedAt?: string | null;
  /** The reader's saved zone, read on the server; Sydney when none. */
  zone?: string | null;
  /** Each name's second line, "NVIDIA · Semiconductors", from the listed names. */
  names?: Record<string, string>;
}

const STORIES_PER_PAGE = 20;
const STALE_AFTER_MS = 24 * 3_600_000;

type Scope = 'all' | 'mine' | 'talked' | 'name';

/**
 * The news feed, as explore-intelligence.html draws it: how many stories the read holds, the names talked
 * about most, then the stories by day. A story opens on its own page; a name (?name=, from a row) shows
 * only its stories, with its own chip, and a story opened from there keeps the name for its back arrow.
 */
/** Said because the counts fell when this changed: one story used to count again for every company it was fetched for. */
const COUNTED_ONCE = ['Each story now counts once for each company it names.', 'Some were counted more than once before, so these counts are lower than they were.'];

export function IntelligenceFeed({ book, feed, hypeMap, source = 'sample', updatedAt = null, zone, names = {} }: IntelligenceFeedProps) {
  const name = oneName(useSearchParams()?.get('name'));
  const ago = useRelativeTime();
  const symbols = useBookSymbols(book);
  const tz = zone ?? DEFAULT_DAY_ZONE;
  const [tab, setTab] = useState<Exclude<Scope, 'name'>>('all');
  const canPersonalise = source === 'live' && symbols.length > 0;
  const scope: Scope = name ? 'name' : tab === 'mine' && !canPersonalise ? 'all' : tab;
  // A long read opens on the newest stories; the rest is one tap away, so the page is not a mile long.
  const [shown, setShown] = useState(STORIES_PER_PAGE);

  // The names with the most relevant stories: a count, never a score.
  const talked = useMemo(
    () => Object.values(hypeMap).sort((a, b) => b.recentCount - a.recentCount || a.ticker.localeCompare(b.ticker)).slice(0, 5),
    [hypeMap],
  );

  const stories = useMemo(() => {
    const picked =
      scope === 'name' && name ? feed.filter((item) => item.tickers.includes(name))
        : scope === 'mine' ? feed.filter((item) => item.tickers.some((t) => symbols.includes(t)))
          : feed;
    // Newest day first (in the reader's zone) so day headings run in order and today is never behind Show older;
    // relevance only breaks ties within a day.
    return sortIntelligenceFeed([...picked]).sort((a, b) =>
      localDayIso(new Date(b.publishedAt), tz).localeCompare(localDayIso(new Date(a.publishedAt), tz)));
  }, [feed, scope, name, symbols, tz]);

  const choose = (value: Scope) => {
    if (value === 'name') return;
    setTab(value);
    setShown(STORIES_PER_PAGE);
    // The name came in the address, so another choice goes back to the whole feed; Back returns to the name.
    if (name) window.history.pushState(null, '', '/intelligence');
  };

  const stale = source === 'live' && updatedAt !== null && Date.now() - Date.parse(updatedAt) > STALE_AFTER_MS;
  const hypeNames = scope === 'talked' ? talked : talked.slice(0, 3);
  const tagged = feed.filter((item) => item.tickers.length > 0).length;
  const days = new Map<string, IntelligenceItem[]>();
  for (const item of stories.slice(0, shown)) {
    const key = localDayIso(new Date(item.publishedAt), tz);
    days.set(key, [...(days.get(key) ?? []), item]);
  }
  const read = source === 'live' && updatedAt ? readWords(updatedAt, tz) : '';

  return (
    <div className="space-y-[12px]">
      {source === 'sample' ? (
        <Notice kind="caution" headline="Sample headlines." lines={['Not real news.', 'Illustrative examples, shown only because no live feed is set up here.']} />
      ) : stale ? (
        <Notice kind="caution" headline={`News as of ${ago(updatedAt)}.`} lines={[`Last read ${shortDay(localDayIso(new Date(updatedAt!), tz))}.`]} />
      ) : null}

      <section className="terminal-panel rounded-panel p-[16px]" aria-label="Stories in this read">
        <HeadlineFigure label="Stories in this read" value={String(feed.length)}
          note={tagged === feed.length ? 'Tagged to the names in them' : `${tagged} tagged to the names in them`} />
      </section>
      <Chips<Scope> label="Stories" value={scope} onChange={choose} options={[
        { value: 'all', label: 'All' },
        ...(canPersonalise ? [{ value: 'mine' as const, label: 'Your names' }] : []),
        { value: 'talked', label: 'Most talked about' },
        ...(name ? [{ value: 'name' as const, label: name }] : []),
      ]} />

      {scope !== 'mine' && (hypeNames.length > 0 ? (
        <>
          <GroupLabel>Most talked about</GroupLabel>
          <ListCard label="Most talked about names" foot={COUNTED_ONCE}>
            {hypeNames.map((hype) => (
              <TickerRow key={hype.ticker} symbol={hype.ticker} company={names[hype.ticker]} value={String(hype.recentCount)}
                sub={`${hype.recentCount === 1 ? 'story' : 'stories'}, 7 days`} href={nameHref(hype.ticker)} />
            ))}
          </ListCard>
        </>
      ) : (
        <p className="text-sub text-ink-2">Story counts have not been computed yet, so nothing is shown rather than sample values.</p>
      ))}

      {scope !== 'talked' && (
        stories.length === 0 ? (
          <p className="text-sub text-ink-2">
            {scope === 'mine' ? 'No stories on your names in this read.' : name ? `No stories on ${name} in this read.` : 'No stories in this read.'}
          </p>
        ) : (
          <>
            {Array.from(days, ([day, items]) => (
              <Fragment key={day}>
                <GroupLabel>{dayName(day)}</GroupLabel>
                <ListCard label={`Stories from ${dayName(day)}`}>
                  {items.map((item) => (
                    <HeadlineRow key={item.id} icon={Newspaper} group="research" title={item.headline} href={storyHref(item.id, name)}
                      meta={[item.sourceName, item.tickers.length ? namesWord(item.tickers.length) : ''].filter(Boolean).join(' · ')} />
                  ))}
                </ListCard>
              </Fragment>
            ))}
            {stories.length > shown && <Action quiet wide onClick={() => setShown((n) => n + STORIES_PER_PAGE)}>Show older</Action>}
          </>
        )
      )}
      <SourceLine words={`${source === 'live' ? `News: Finnhub${read ? `, read ${read}` : ''}` : 'Sample headlines'} · Most talked about counts news, not quality`} />
    </div>
  );
}
