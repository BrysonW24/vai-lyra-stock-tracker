'use client';

import { Chips, Sheet } from '@/components/ScreenKitForms';
import { useBookSymbols } from '@/components/briefing/useDeviceSymbols';
import type { BriefingBook } from '@/lib/updates/book';

import Link from 'next/link';
import { useState } from 'react';
import { Activity, ArrowUpRight, CalendarDays, ChevronRight, Newspaper } from 'lucide-react';
import { useRelativeTime } from '@/lib/use-relative-time';
import { DataMark } from '@/components/phone/DataLabel';
import { safeSourceUrl } from '@/components/SourceLink';
import { LocalTime } from '@/components/LocalTime';
import type { FeedItem, FeedKind, FeedTone } from '@/lib/feed';
import { Action, ListCard, PlainRow } from '@/components/ScreenKit';
import { dayLabel, localDayIso } from '@/lib/local-day';

/** Rows shown before "Show older": a day or so of the wire, not 169 rows (uplift, mockup explore-wire). */
const PAGE = 30;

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

/** The sentence of a row, with the ticker as plain bold type: the whole row is the one thing to tap. */
function rowSentence(item: FeedItem): string {
  return item.ticker && item.text.toUpperCase().startsWith(`${item.ticker.toUpperCase()} `) ? item.text.slice(item.ticker.length + 1) : item.text;
}

/**
 * An opened item's title says whose it is, as its row does: "CTSH score rose to 100 ...". The engine's text for a
 * signal change has no ticker and starts in lower case, so the title used to read "score rose to 100 ..." (walk, 20 Dec).
 */
function sheetTitle(item: FeedItem): string {
  if (item.ticker) return `${item.ticker} ${rowSentence(item)}`;
  return item.text.charAt(0).toUpperCase() + item.text.slice(1);
}

/**
 * One line of the wire, and one tap: a signal change opens its view, a headline or event opens the page it was
 * read from, and a row with nothing to open is plain. No link sits inside another.
 */
function WireRow({ item, ago, onOpen }: { item: FeedItem; ago: string; onOpen: () => void }) {
  const Icon = KIND_ICON[item.kind];
  const url = item.kind === 'signal' || item.sample ? null : safeSourceUrl(item.url);
  const body = (
    <>
      <span className={`mt-0.5 shrink-0 ${TONE[item.tone]}`}>
        <Icon size={18} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sub font-medium leading-snug text-ink">
          {item.ticker ? <span className="font-mono font-semibold">{item.ticker}</span> : null}
          {item.ticker ? ' ' : ''}
          {rowSentence(item)}
        </span>
        {item.kind !== 'signal' && !item.sample ? (
          <span className="mt-0.5 block font-mono text-xs text-ink-3">
            {ago} · {url ? `Source: ${item.source}` : `Source: ${item.source} (no link stored)`}
            {url && item.readAt ? <> - read <LocalTime iso={item.readAt} /></> : null}
          </span>
        ) : (
          <span className="mt-0.5 block font-mono text-xs text-ink-3">
            {ago} · {item.source}
            {item.sample ? ' · sample' : ''}
          </span>
        )}
      </span>
    </>
  );
  const look = 'flex min-h-[52px] w-full items-start gap-2 px-3 py-2 text-left';
  if (item.kind === 'signal' && !item.sample) {
    return (
      <button type="button" onClick={onOpen} className={`${look} transition hover:bg-panel`}>
        {body}
        <ChevronRight aria-hidden size={18} className="mt-0.5 shrink-0 text-ink-3" />
      </button>
    );
  }
  if (url) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className={`${look} transition hover:bg-panel`}>
        {body}
        <ArrowUpRight aria-hidden size={18} className="mt-0.5 shrink-0 text-ink-3" />
      </a>
    );
  }
  return <div className={look}>{body}</div>;
}

const STATUS_WORDS: Record<NonNullable<FeedItem['status']>, string> = { improving: 'Improving', weakening: 'Weakening', neutral: 'No clear direction' };

/** A signal change opened: what the engine recorded, the headlines of the same day, and the way to the ticker. */
function SignalView({ item, sameDay }: { item: FeedItem; sameDay: FeedItem[] }) {
  return (
    <div className="space-y-3">
      <ListCard label="What changed">
        {item.status ? <PlainRow name="Direction" value={STATUS_WORDS[item.status]} tone={item.status === 'improving' ? 'up' : item.status === 'weakening' ? 'down' : 'flat'} /> : null}
        {typeof item.change === 'number' && item.change !== 0 ? <PlainRow name="Score moved" value={`${item.change > 0 ? '+' : ''}${item.change}`} tone={item.change > 0 ? 'up' : 'down'} /> : null}
        <PlainRow name="Recorded" second={item.source} value="" />
      </ListCard>
      <p className="font-mono text-xs text-ink-3"><LocalTime iso={item.time} /></p>
      {sameDay.length > 0 ? (
        <ListCard title="Headlines the same day" label="Headlines the same day">
          {sameDay.map((n) => (
            <li className="border-b border-line last:border-b-0" key={n.id}>
              <a href={safeSourceUrl(n.url) ?? undefined} target="_blank" rel="noopener noreferrer" className="flex min-h-[52px] items-center gap-3 py-2 transition hover:bg-panel">
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 block text-body font-semibold leading-[1.3] text-ink">{n.text}</span>
                  <span className="block truncate text-xs text-ink-3">{n.source}</span>
                </span>
                <ArrowUpRight aria-hidden size={18} className="shrink-0 text-ink-3" />
              </a>
            </li>
          ))}
        </ListCard>
      ) : null}
      {item.ticker ? (
        // The wire's rows are the universe's score changes, the same for everyone: this link may prefetch off, like every ticker link.
        <Link prefetch={false} href={`/tickers/${item.ticker}`} className="inline-flex min-h-11 w-full items-center justify-center gap-[6px] rounded-control bg-[image:var(--lyra-brand-gradient)] px-[16px] py-[6px] text-center text-body font-semibold leading-tight text-[color:var(--lyra-on-brand)] transition hover:brightness-105">
          Open {item.ticker}
        </Link>
      ) : null}
    </div>
  );
}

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
  zone,
  todayIso,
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
  /** The reader's saved zone and today in it, both read on the server (as /calendar does), so the day headings are there from the first paint. Without them there are no headings. */
  zone?: string;
  todayIso?: string;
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
  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);

  const personal = scope === 'mine' && names.length > 0 && liveItems.length > 0;
  const shown = list.filter((item) =>
    (filter === 'all' || filter === item.kind) &&
    (!personal || (!item.sample && item.ticker && names.includes(item.ticker))),
  );
  // The badge asserts only what the stream actually contains: a pulsing Live needs at
  // least one genuinely live row; an all-sample stream says Sample (2026-08-11 audit).
  // An empty stream holds neither, so it carries no badge, however healthy the feeds are.
  const visible = shown.slice(0, limit);
  const dayOf = (item: FeedItem) => (zone && todayIso ? localDayIso(new Date(item.time), zone) : '');
  const yesterday = todayIso ? new Date(Date.parse(`${todayIso}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10) : '';
  const dayHeading = (day: string) => (day === todayIso ? `Today, ${dayLabel(day).replace(/^\w+ /, '')}` : day === yesterday ? `Yesterday, ${dayLabel(day).replace(/^\w+ /, '')}` : dayLabel(day));
  const opened = list.find((item) => item.id === openId && item.kind === 'signal') ?? null;
  const sameDay = (a: FeedItem, b: FeedItem) => (zone && todayIso ? localDayIso(new Date(a.time), zone) === localDayIso(new Date(b.time), zone) : a.time.slice(0, 10) === b.time.slice(0, 10));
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
        {visible.map((item, index) => {
          const day = dayOf(item);
          const newDay = day !== '' && (index === 0 || day !== dayOf(visible[index - 1]!));
          return (
            <div key={item.id}>
              {newDay && <p className="bg-chrome px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-ink-3">{dayHeading(day)}</p>}
              <WireRow item={item} ago={ago(item.time)} onOpen={() => setOpenId(item.id)} />
            </div>
          );
        })}
      </div>

      {shown.length > visible.length && (
        <div className="border-t border-line p-3">
          <Action quiet wide onClick={() => setLimit((n) => n + PAGE)}>
            Show older
          </Action>
        </div>
      )}

      <Sheet open={Boolean(opened)} title={opened ? sheetTitle(opened) : ''} onClose={() => setOpenId(null)}>
        {opened ? <SignalView item={opened} sameDay={list.filter((n) => n.kind === 'news' && !n.sample && n.ticker === opened.ticker && Boolean(safeSourceUrl(n.url)) && sameDay(n, opened))} /> : null}
      </Sheet>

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
