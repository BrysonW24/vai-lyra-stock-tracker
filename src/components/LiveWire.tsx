'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Activity, CalendarDays, Newspaper, type LucideIcon } from 'lucide-react';
import { CalendarEventDrawer } from '@/components/calendar/CalendarEventDrawer';
import { Chips, Segmented, Sheet } from '@/components/ScreenKitForms';
import { Action, GroupLabel, HeadlineRow, IconTile, ListCard, Notice, PlainRow, SourceLine, type TileGroup } from '@/components/ScreenKit';
import { useBookSymbols, useDeviceBook } from '@/components/briefing/useDeviceSymbols';
import type { CalendarNames } from '@/components/calendar/words';
import { LocalTime } from '@/components/LocalTime';
import { DataMark } from '@/components/phone/DataLabel';
import { safeSourceUrl } from '@/components/SourceLink';
import { TryAgain } from '@/components/TryAgain';
import { byDay, closeWords, dayWords, openedTitle, rowLine, rowTitle, sameDayAs, sourceWords, wasWords, whenWords } from '@/components/wire/words';
import type { MarketDays } from '@/lib/calendar';
import type { FeedItem, FeedKind } from '@/lib/feed';
import { STATUS_WORD } from '@/lib/score-words';
import type { BriefingBook } from '@/lib/updates/book';
import type { SignalRow } from '@/types/scanner';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';

/** Days on the page before "Show older", as explore-wire.html draws them, and rows of one day before the rest of it. */
const DAYS = 2;
const DAY_ROWS = 10;
/** Rows at a time where no day is known. */
const PAGE = 30;

const TILE: Record<FeedKind, { icon: LucideIcon; group: TileGroup }> = {
  signal: { icon: Activity, group: 'discover' },
  news: { icon: Newspaper, group: 'research' },
  event: { icon: CalendarDays, group: 'practice' },
};

const FILTERS: Array<{ value: 'all' | FeedKind; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'signal', label: 'Signals' },
  { value: 'news', label: 'News' },
  { value: 'event', label: 'Events' },
];

/** What each kind of row is read from, as the incomplete-list line names it, and what its own tab says when that read failed. */
const PART: Record<FeedKind, { name: string; failed: string; why: string; rest: string }> = {
  signal: { name: 'signal changes', failed: 'Signal changes unavailable', why: 'Lyra could not read the signal changes.', rest: 'News and events are still shown under All.' },
  news: { name: 'the news', failed: 'News unavailable', why: 'Lyra could not read the headlines.', rest: 'Signals and events are still shown under All.' },
  event: { name: 'the calendar', failed: 'Events unavailable', why: 'Lyra could not read the calendar.', rest: 'Signals and news are still shown under All.' },
};

/**
 * One line of the wire, and one tap: a signal change or an event opens its view, a headline opens the page it was
 * read from, and a row with nothing to open is plain. No link sits inside another.
 */
function WireRow({ item, zone, onOpen }: { item: FeedItem; zone?: string; onOpen: () => void }) {
  const url = item.kind === 'news' && !item.sample ? safeSourceUrl(item.url) : null;
  const opens = !item.sample && (item.kind === 'signal' || Boolean(item.event));
  const time = whenWords(item, zone);
  const body = (
    <>
      <IconTile {...TILE[item.kind]} row />
      <span className="min-w-0 flex-1">
        <span className="block break-words text-body font-semibold leading-[1.25] text-ink">{rowTitle(item)}</span>{' '}
        <span className="block break-words text-xs text-ink-3">{rowLine(item, Boolean(url))}</span>
      </span>{' '}
      {time ? <span className="shrink-0 font-mono text-sm tabular-nums text-ink-2">{time}</span> : null}
    </>
  );
  const look = 'flex min-h-[52px] w-full items-center gap-[12px] py-[8px] text-left';
  return (
    <li className="border-b border-line last:border-b-0">
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className={`${look} transition hover:bg-panel`}>{body}</a>
      ) : opens ? (
        <button type="button" onClick={onOpen} className={`${look} transition hover:bg-panel`}>{body}</button>
      ) : (
        <div className={look}>{body}</div>
      )}
    </li>
  );
}

const DIRECTION: Record<NonNullable<FeedItem['status']>, string> = { improving: 'Improving', weakening: 'Weakening', neutral: 'No clear direction' };

/** A signal change opened: the score and status before and after, the headlines of the same day, and the way to the ticker. */
function SignalView({ item, sameDay }: { item: FeedItem; sameDay: FeedItem[] }) {
  const { read } = item;
  const close = closeWords(item);
  return (
    <div className="space-y-[12px]">
      {item.who ? <p className="-mt-[8px] text-sub text-ink-3">{item.who}</p> : null}
      <ListCard label="What changed">
        {read ? (
          <>
            <PlainRow tall name="Score" value={String(read.score)} second={wasWords(read.was, read.basis)} />
            <PlainRow tall name="Status" value={STATUS_WORD[read.status]}
              second={read.wasStatus ? (read.wasStatus === read.status ? 'No change' : `Was ${STATUS_WORD[read.wasStatus]}`) : undefined} />
            {read.momentum ? <PlainRow tall name="Momentum" second={read.momentum} /> : null}
          </>
        ) : (
          <>
            {item.status ? <PlainRow tall name="Direction" value={DIRECTION[item.status]} /> : null}
            {item.change ? <PlainRow tall name="Score moved" value={`${item.change > 0 ? '+' : ''}${item.change}`} /> : null}
          </>
        )}
      </ListCard>
      {read ? <ScoreLabel /> : null}
      {sameDay.length > 0 ? (
        <ListCard title="Headlines the same day">
          {sameDay.map((news) => <HeadlineRow key={news.id} title={news.text} meta={news.source} href={safeSourceUrl(news.url) ?? undefined} external />)}
        </ListCard>
      ) : null}
      {item.ticker ? (
        // The wire's rows are the universe's score changes, the same for everyone: this link may prefetch off, like every ticker link.
        <Link prefetch={false} href={`/tickers/${item.ticker}`} className="inline-flex min-h-11 w-full items-center justify-center gap-[6px] rounded-control bg-[image:var(--lyra-brand-gradient)] px-[16px] py-[6px] text-center text-body font-semibold leading-tight text-[color:var(--lyra-on-brand)] transition hover:brightness-105">
          Open {item.ticker}
        </Link>
      ) : null}
      <div className="text-xs text-ink-3">
        {close ? <p>{item.source}, {close}</p> : null}
        <p>{read?.basis === 'daily' ? 'Prices read' : `${item.source},`} <LocalTime iso={item.time} /></p>
      </div>
    </div>
  );
}

/**
 * The wire as explore-wire.html draws it: a four-part switch, Everything or My names, a card for each day with one
 * tap a row, two days at first, and one source line.
 */
export function LiveWire({
  items,
  solo = false,
  unread = [],
  unlisted = [],
  signals = [],
  companies,
  held,
  watched,
  book,
  zone,
  todayIso,
  marketToday,
  newsReadAt,
  children,
}: {
  items: FeedItem[];
  /** Solo records no signal changes and syncs no feeds, so its empty wire promises nothing. */
  solo?: boolean;
  /** The kinds whose read failed, so a gap here may not be a real one. */
  unread?: FeedKind[];
  /** Tickers Lyra has no company for. Their dates are left out, as /calendar leaves them out, unless the reader holds or watches the name. */
  unlisted?: string[];
  /** The scanned rows behind the events shown, for an opened event. */
  signals?: SignalRow[];
  /** Each scanned name's company and group, as /calendar passes it, so an opened event carries the same line under its title. */
  companies?: CalendarNames;
  /** An account's holdings and watchlist, apart: an opened event says which the name is in. A book kept on this device is read here. */
  held?: string[];
  watched?: string[];
  book?: BriefingBook;
  /** The reader's saved zone and today in it, both read on the server (as /calendar does), so the day headings are there from the first paint. Without today there are no headings. */
  zone?: string;
  todayIso?: string;
  /** Each market's own today, as /calendar passes it: an opened event says the same thing on both pages. */
  marketToday?: MarketDays;
  /** When the headlines were last read. */
  newsReadAt?: string | null;
  /** What stands after the days and before the source line. */
  children?: ReactNode;
}) {
  const names = useBookSymbols(book);
  const device = useDeviceBook(book?.mode === 'device');
  const [filter, setFilter] = useState<'all' | FeedKind>('all');
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const [days, setDays] = useState(DAYS);
  const [whole, setWhole] = useState<string[]>([]);
  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);

  // Sample and live rows never share one list (row 518, D3): with any live row on the wire the
  // sample rows are left off; only a wire with no live row at all shows its samples, marked once.
  const liveItems = items.filter((item) => !item.sample);
  const isLive = liveItems.length > 0;
  const kept = isLive ? liveItems : items;
  const samplesLeftOut = items.length - kept.length;
  const list = kept.filter((item) => item.kind !== 'event' || !item.ticker || !unlisted.includes(item.ticker) || names.includes(item.ticker));
  const mine = scope === 'mine' && isLive;
  const shown = list.filter((item) => (filter === 'all' || filter === item.kind) && (!mine || (item.ticker && names.includes(item.ticker))));

  const grouped = todayIso ? byDay(shown, zone) : null;
  const groups = grouped
    ? grouped.slice(0, days).map(({ day, items: all }) => ({ day, all, rows: whole.includes(day) ? all : all.slice(0, DAY_ROWS) }))
    : [{ day: '', all: shown.slice(0, limit), rows: shown.slice(0, limit) }];
  const older = grouped ? grouped.length > days : shown.length > limit;

  const opened = list.find((item) => item.id === openId) ?? null;
  // Whether the opened event's name is in the reader's own book. A sample book, or none, is nobody's.
  const eventTicker = opened?.event?.ticker?.toUpperCase();
  const own = book?.mode === 'device' ? device : book?.mode === 'account' ? { held: held ?? [], watched: watched ?? [] } : null;
  const inBook = (symbols: string[] | undefined) => !!eventTicker && !!symbols?.some((symbol) => symbol.toUpperCase() === eventTicker);
  const signal = opened?.kind === 'signal' ? opened : null;
  const sameDay = signal
    ? list.filter((item) => item.kind === 'news' && !item.sample && item.ticker === signal.ticker && safeSourceUrl(item.url) && sameDayAs(signal, item, zone))
    : [];
  const empty = list.length === 0;
  const failedTab = !empty && shown.length === 0 && filter !== 'all' && unread.includes(filter) ? PART[filter] : null;
  const missing = unread.filter((kind) => filter === 'all' || filter === kind).map((kind) => PART[kind].name);

  return (
    <section aria-label="Feed" className="space-y-[12px]">
      <p role="status" className="sr-only">{shown.length} {shown.length === 1 ? 'item' : 'items'}</p>
      <Segmented label="Show" value={filter} onChange={setFilter} options={FILTERS} />
      {isLive && (
        <Chips label="Whose names" options={[{ value: 'all', label: 'Everything' }, { value: 'mine', label: 'My names' }]} value={scope} onChange={setScope} />
      )}

      {shown.some((item) => item.sample) && (
        <div className="flex flex-wrap items-center gap-[8px] text-xs text-ink-2">
          <DataMark kind="sample" />
          <p>Rows tagged &quot;sample&quot; are examples, not real news.</p>
        </div>
      )}
      {!empty && !failedTab && missing.length > 0 && (
        <p className="text-xs leading-snug text-ink-3">Could not be read just now: {missing.join(', ')}. This list may be incomplete.</p>
      )}

      {empty ? (
        unread.length > 0 ? (
          <>
            <Notice kind="trouble" headline="The wire could not be read just now" />
            <TryAgain />
          </>
        ) : solo ? (
          <Notice headline="Nothing on the wire" lines={['Solo keeps no history of signal changes and has no news feed.', 'Coming dates are in Calendar.']} />
        ) : (
          <Notice headline="Nothing on the wire yet" lines={['Signal changes appear after the next scan.', 'Headlines and dates appear as Lyra reads them.']} />
        )
      ) : failedTab ? (
        <>
          <Notice kind="trouble" headline={failedTab.failed} lines={[failedTab.why, failedTab.rest]} />
          <TryAgain />
        </>
      ) : shown.length === 0 ? (
        <>
          {mine
            ? <Notice headline={names.length > 0 ? 'No matching items for your names.' : 'You have no names here yet'} lines={names.length > 0 ? undefined : ['Names you watch or hold appear here.']} />
            : <Notice headline="Nothing of this kind on the wire." />}
          {mine && <Action quiet wide onClick={() => setScope('all')}>Show everything</Action>}
        </>
      ) : (
        groups.map(({ day, all, rows }) => {
          const words = todayIso && day ? dayWords(day, todayIso) : null;
          return (
            <div key={day} className="space-y-[8px]">
              {words && <GroupLabel>{words.heading}</GroupLabel>}
              <ListCard label={words?.heading ?? 'Newest first'}>
                {rows.map((item) => <WireRow key={item.id} item={item} zone={zone} onOpen={() => setOpenId(item.id)} />)}
              </ListCard>
              {words && all.length > rows.length && (
                <Action quiet wide onClick={() => setWhole([...whole, day])}>Show the rest of {words.inline}</Action>
              )}
            </div>
          );
        })
      )}

      {older && (
        <Action quiet wide onClick={() => (grouped ? setDays(days + DAYS) : setLimit(limit + PAGE))}>
          Show older
        </Action>
      )}
      {samplesLeftOut > 0 && (
        <p className="text-xs text-ink-3">
          {`${samplesLeftOut} sample ${samplesLeftOut === 1 ? 'row is' : 'rows are'} left off, so sample and live rows are never mixed in one list.`}
        </p>
      )}
      {children}
      {/* A signal change on show says its score in its title: the line is said once, under the list. */}
      {groups.some(({ rows }) => rows.some((item) => item.kind === 'signal' && !item.sample && item.read)) && <ScoreLabel />}
      {!empty && <SourceLine words={sourceWords(list, newsReadAt, zone, todayIso)} />}

      <Sheet open={Boolean(signal)} title={signal ? openedTitle(signal) : ''} onClose={() => setOpenId(null)}>
        {signal ? <SignalView item={signal} sameDay={sameDay} /> : null}
      </Sheet>
      <CalendarEventDrawer event={opened?.event ?? null} names={companies} signals={signals} source="live" todayIso={todayIso} marketToday={marketToday} time={opened?.clock}
        held={inBook(own?.held)} watched={inBook(own?.watched)} onClose={() => setOpenId(null)} />
    </section>
  );
}
