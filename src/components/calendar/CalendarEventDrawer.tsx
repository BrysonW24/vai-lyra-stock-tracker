'use client';

import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { DetailDrawer } from '@/components/DetailDrawer';
import { SourceLink } from '@/components/SourceLink';
import { ListCard, PlainRow, Tag } from '@/components/ScreenKit';
import { DataMark } from '@/components/phone/DataLabel';
import { dayLabel, localDayIso } from '@/lib/local-day';
import { daysUntil, eventTypeLabel, eventRiskForTicker, macroEventMeta, stillOnItsMarketDay, todayInMarketWords, type CalendarEvent, type MarketDays } from '@/lib/calendar';
import type { SignalRow } from '@/types/scanner';

export function CalendarEventDrawer({
  event, signals, events, source = 'sample', todayIso, marketToday, time, held, watched, onClose,
}: {
  event: CalendarEvent | null;
  signals: SignalRow[];
  events?: CalendarEvent[];
  source?: 'live' | 'sample';
  todayIso?: string;
  /** Each market's own today: a row the reader's day has passed but its market's has not reads "Today in New York". */
  marketToday?: MarketDays;
  time?: string | null;
  held?: boolean;
  watched?: boolean;
  onClose: () => void;
}) {
  if (!event) return null;
  const today = new Date(`${todayIso ?? localDayIso(new Date())}T00:00:00Z`);
  const days = daysUntil(event.date, today);
  const macro = macroEventMeta(event);
  const signal = signals.find((s) => s.symbol === event.ticker);
  const scored = signal && !signal.sample && source === 'live' && Number.isFinite(signal.score);
  const type = event.type === 'macro' ? 'Economy' : eventTypeLabel(event.type);
  const company = [event.ticker, signal?.companyName].filter(Boolean).join(' · ');
  const date = `${dayLabel(event.date)} ${event.date.slice(0, 4)}`;
  const label = days === 0 ? 'Today' : days === 1 ? 'Tomorrow'
    : days < 0 ? (marketToday && stillOnItsMarketDay(event, marketToday) ? todayInMarketWords(event) : `${Math.abs(days)}d ago`)
    : `in ${days}d`;
  return (
    <DetailDrawer open onClose={onClose} title={event.title} subtitle={company || type}
      badge={source === 'sample' ? <DataMark kind="sample" /> : <Tag>{type}</Tag>}>
      <ListCard title={event.type === 'earnings' ? 'Earnings detail' : 'Event details'}>
        <PlainRow name="When" value={date} second={`${label} · ${time ?? macro?.timeLocal ?? 'Time not supplied'}`} />
        <PlainRow name="Importance" value={event.importance} />
        {event.ticker && <PlainRow name="Event risk" value={source === 'sample' || signal?.sample || !signal || !events ? 'not assessed' : eventRiskForTicker(event.ticker, signals, events, today)} />}
        {scored && <PlainRow name="Score at last scan" value={String(signal.score)} />}
        {held && <PlainRow name="In your book" value="Held" />}
        {watched && <PlainRow name="On your watchlist" value="Watching" />}
      </ListCard>
      {event.description && <p className="text-sub leading-relaxed text-ink-2">{event.description}</p>}
      {macro && (
        <section className="space-y-1">
          <h2 className="text-body font-semibold text-ink">Why it matters</h2>
          <p className="text-sub leading-relaxed text-ink-2">{macro.framing}</p>
          <a href={macro.sourceUrl} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1 text-sub text-blue-info underline">
            {macro.sourceLabel} <ArrowUpRight aria-hidden size={16} />
          </a>
        </section>
      )}
      {event.ticker && (
        <Link href={`/tickers/${event.ticker}`} prefetch={false}
          className="flex min-h-[44px] items-center justify-center gap-1 rounded-control bg-[image:var(--lyra-brand-gradient)] px-3 py-2 text-body font-semibold text-[color:var(--lyra-on-brand)]">
          Open {event.ticker} <ArrowUpRight aria-hidden size={16} />
        </Link>
      )}
      {source === 'live' && event.source && (
        <SourceLink name={event.source.name} href={event.source.url} readAt={event.source.readAt} readDay={event.source.dayOnly} className="max-w-full flex-wrap !text-xs" />
      )}
    </DetailDrawer>
  );
}
