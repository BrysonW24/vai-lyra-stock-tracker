'use client';

import { Chips } from '@/components/ScreenKitForms';
import { useBookSymbols } from '@/components/briefing/useDeviceSymbols';
import type { BriefingBook } from '@/lib/updates/book';

import Link from 'next/link';
import { useState } from 'react';
import { Activity, CalendarDays, Newspaper } from 'lucide-react';
import { useRelativeTime } from '@/lib/use-relative-time';
import { DataMark } from '@/components/phone/DataLabel';
import { SourceLink } from '@/components/SourceLink';
import type { FeedItem, FeedKind, FeedTone } from '@/lib/feed';
import { TAP_INLINE } from '@/lib/tap';

const TONE: Record<FeedTone, string> = {
  pos: 'text-positive',
  neg: 'text-negative',
  warn: 'text-accent',
  neutral: 'text-pending',
};

const KIND_ICON: Record<FeedKind, typeof Activity> = {
  signal: Activity,
  news: Newspaper,
  event: CalendarDays,
};

const FILTERS: Array<{ key: 'all' | FeedKind; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'signal', label: 'Signals' },
  { key: 'news', label: 'News' },
  { key: 'event', label: 'Events' },
];

/** What each kind of row is read from, as the incomplete-list line names it. */
const PART: Record<FeedKind, string> = { signal: 'signal changes', news: 'the news', event: 'the calendar' };

/**
 * Live Wire feed - dense rolling stream of every signal change + market/policy headlines,
 * newest first, with small minimal kind filters.
 */
export function LiveWire({
  items,
  intelligenceIsSample = true,
  hasLiveSignalChanges = false,
  solo = false,
  unread = [],
  book,
}: {
  items: FeedItem[];
  /** True when the ticker-news stream is the bundled illustrative sample (no live worker rows). */
  intelligenceIsSample?: boolean;
  /** True when at least one signal-change row genuinely came from the live engine. */
  hasLiveSignalChanges?: boolean;
  /** Solo records no signal changes and syncs no feeds, so its empty wire promises nothing. */
  solo?: boolean;
  /** The kinds whose read failed, so a gap here may not be a real one. */
  unread?: FeedKind[];
  book?: BriefingBook;
}) {
  const ago = useRelativeTime();
  const [filter, setFilter] = useState<'all' | FeedKind>('all');
  // Sample and live rows never share one list (row 518, D3): with any live row on the wire the
  // sample rows are left off; only a wire with no live row at all shows its samples, marked once.
  const liveItems = items.filter((item) => !item.sample);
  const list = liveItems.length > 0 ? liveItems : items;
  const samplesLeftOut = items.length - list.length;
  const names = useBookSymbols(book);
  const [scope, setScope] = useState('all');
  const personal = scope === 'mine' && names.length > 0 && liveItems.length > 0;
  const shown = list.filter((item) =>
    (filter === 'all' || filter === item.kind) &&
    (!personal || (!item.sample && item.ticker && names.includes(item.ticker))),
  );
  // The badge asserts only what the stream actually contains: a pulsing Live needs at
  // least one genuinely live row; an all-sample stream says Sample (2026-08-11 audit).
  // An empty stream holds neither, so it carries no badge, however healthy the feeds are.
  const isLive = liveItems.length > 0;
  const empty = items.length === 0;
  const soloEmpty = solo && items.length === 0;
  const readFailed = unread.length > 0;
  const missing = unread.filter((kind) => filter === 'all' || filter === kind).map((kind) => PART[kind]);

  return (
    <section className="terminal-panel overflow-hidden rounded-panel">
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
        <div className="min-w-0">
          <p className="text-body font-semibold text-ink" role="status">{shown.length} {shown.length === 1 ? 'item' : 'items'}</p>
        </div>
        {empty ? null : isLive ? (
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold uppercase tracking-[0.12em] text-positive">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-positive opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-positive" />
            </span>
            Live
          </span>
        ) : list.some((item) => item.sample) ? (
          <DataMark kind="sample" />
        ) : null}
      </div>

      <div className="space-y-2 border-b border-line p-3">
        <Chips label="Feed" options={FILTERS.map(({key, label}) => ({value: key, label}))} value={filter} onChange={setFilter} />
        {names.length > 0 && isLive && (
          <Chips label="Whose names" options={[{value: 'all', label: 'Everything'}, {value: 'mine', label: 'My names'}]}
            value={scope} onChange={setScope} />
        )}
      </div>

      {shown.some((item) => item.sample) && (
        <p className="border-b border-line bg-accent-tint px-3 py-1.5 text-xs leading-snug text-accent">
          Rows tagged &quot;sample&quot; are examples, not real news.
        </p>
      )}

      {!empty && missing.length > 0 && (
        <p className="border-b border-line px-3 py-1.5 text-xs leading-snug text-ink-3">
          Could not be read just now: {missing.join(', ')}. This list may be incomplete.
        </p>
      )}

      <div className="divide-y divide-line">
        {shown.length === 0 && (empty || missing.length === 0) && (
          <p className="px-3 py-4 text-xs text-ink-3">
            {readFailed && empty
              ? 'The wire could not be read just now. Reload in a minute.'
              : soloEmpty
              ? 'Nothing on the wire. Solo keeps no history of signal changes and has no news or calendar feed. Nothing is invented to fill the gap.'
              : empty
                ? 'Nothing has been recorded yet. Rows appear as the engine records signal changes and the news and calendar feeds sync. Nothing is invented to fill the gap.'
                : personal ? 'No matching items for your names.' : 'Nothing of this kind on the wire.'}
          </p>
        )}
        {shown.map((item) => {
          const Icon = KIND_ICON[item.kind];
          return (
            <div key={item.id} className="flex items-start gap-2 px-3 py-2">
              <span className={`mt-0.5 shrink-0 ${TONE[item.tone]}`}>
                <Icon size={18} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sub font-medium leading-snug text-ink">
                  {item.ticker && (
                    <>
                      {/* A ticker inside the sentence: 44px to tap on a touch screen without moving the line (row 614). */}
                      <Link prefetch={false} href={`/tickers/${item.ticker}`} className={`font-mono font-semibold text-ink underline-offset-2 hover:underline ${TAP_INLINE}`}>
                        {item.ticker}
                      </Link>{' '}
                    </>
                  )}
                  {item.ticker && item.text.toUpperCase().startsWith(`${item.ticker.toUpperCase()} `)
                    ? item.text.slice(item.ticker.length + 1)
                    : item.text}
                </p>
                {/* Row 525: a news or event row from a source links to the original, with when Lyra read it. */}
                {item.kind !== 'signal' && !item.sample ? (
                  <>
                    <p className="mt-0.5 font-mono text-xs text-ink-3">{ago(item.time)}</p>
                    <SourceLink name={item.source} href={item.url} readAt={item.readAt} className="-ml-2 max-w-full flex-wrap" />
                  </>
                ) : (
                  <p className="mt-0.5 font-mono text-xs text-ink-3">
                    {ago(item.time)} · {item.source}
                    {item.sample ? ' · sample' : ''}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {!empty && <p className="border-t border-line px-3 py-1.5 font-mono text-xs text-ink-3">
        {hasLiveSignalChanges
          ? intelligenceIsSample
            ? 'Signal changes are live from the engine. The news and macro/policy wire is still an illustrative sample until live newsflow lands.'
            : 'Signal changes and ticker news are live; the macro/policy wire is still a sample until it wires in.'
          : list.some((item) => item.sample)
            ? 'No live signal changes recorded yet. Everything tagged "· sample" is illustrative - nothing untagged is invented.'
            : 'No live signal changes recorded yet.'}
        {samplesLeftOut > 0 && ` ${samplesLeftOut} sample ${samplesLeftOut === 1 ? 'row is' : 'rows are'} left off, so sample and live rows are never mixed in one list.`}
      </p>}
    </section>
  );
}
