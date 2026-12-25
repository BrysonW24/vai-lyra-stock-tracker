'use client';

import { ArrowUpRight } from 'lucide-react';
import { DetailDrawer } from '@/components/DetailDrawer';
import { SourceLink } from '@/components/SourceLink';
import { Action, KeyValueLine, ListCard, PlainRow, SourceLine } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { DataMark } from '@/components/phone/DataLabel';
import { dayLabel, localDayIso } from '@/lib/local-day';
import { daysUntil, eventRiskForTicker, macroEventMeta, stillOnItsMarketDay, todayInMarketWords, type CalendarEvent, type MarketDays } from '@/lib/calendar';
import { scoredAtWords } from '@/lib/score-words';
import type { SignalRow } from '@/types/scanner';
import { companyRowLine, marketRowLine, openedTitle, plainDescription, quarterOf, sourceWords, type CalendarNames } from './words';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';

/**
 * An event opened, as explore-calendar.html draws it: Back, "Adobe earnings" over "ADBE · Adobe · Software",
 * then When, Quarter, Score at last scan and In your book, one gradient Open, and one source line. A row
 * the calendar holds nothing for is left out. How much it matters, and the link to where the date came
 * from with when it was read, wait one tap deeper.
 */
export function CalendarEventDrawer({
  event, signals, names, events, source = 'sample', todayIso, marketToday, time, held, watched, onClose,
}: {
  event: CalendarEvent | null;
  signals: SignalRow[];
  /** Each scanned name's company and group. Without it, the signals' own company is used. */
  names?: CalendarNames;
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
  const companies = names ?? Object.fromEntries(signals.map((s) => [s.symbol, { company: s.companyName }]));
  const sub = event.ticker
    ? [event.ticker, event.type === 'earnings' || event.type === 'ipo' ? companyRowLine(event, companies) : undefined].filter(Boolean).join(' · ')
    : marketRowLine(event);
  const label = days === 0 ? 'Today' : days === 1 ? 'Tomorrow'
    : days < 0 ? (marketToday && stillOnItsMarketDay(event, marketToday) ? todayInMarketWords(event) : `${Math.abs(days)}d ago`)
    : `In ${days} days`;
  const quarter = quarterOf(event);
  const risk = event.ticker && source === 'live' && signal && !signal.sample && events ? eventRiskForTicker(event.ticker, signals, events, today) : null;
  const importance = event.importance.charAt(0).toUpperCase() + event.importance.slice(1);
  const about = event.description ? plainDescription(event.description) : '';
  const linked = source === 'live' ? event.source : undefined;
  return (
    <DetailDrawer back open onClose={onClose} title={openedTitle(event, companies)} subtitle={sub}>
      {/* The demo tour's dates are made up: said over the card, since the opened view carries no badge. */}
      {source === 'sample' && <p className="flex"><DataMark kind="sample" /></p>}
      <ListCard label={event.type === 'earnings' ? 'Earnings detail' : 'Event details'}>
        <PlainRow name="When" value={dayLabel(event.date)} second={`${label} · ${time ?? macro?.timeLocal ?? 'Time not supplied'}`} />
        {quarter && <PlainRow name="Quarter" value={quarter} />}
        {scored && <PlainRow name="Score at last scan" value={String(signal.score)} second={scoredAtWords(signal.scoredDay)} />}
        {(held || watched) && <PlainRow name="In your book" value={held && watched ? 'Held, on your watchlist' : held ? 'Held' : 'On your watchlist'} />}
      </ListCard>
      {scored && <ScoreLabel />}
      {about && <p className="text-sub leading-relaxed text-ink-2">{about}</p>}
      {macro && (
        <section className="space-y-1">
          <h2 className="text-body font-semibold text-ink">Why it matters</h2>
          <p className="text-sub leading-relaxed text-ink-2">{macro.framing}</p>
          {/* The stored source below links to the same schedule, so this one stands in only when there is none. */}
          {!linked?.url && (
            <a href={macro.sourceUrl} target="_blank" rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1 text-sub text-blue-info underline">
              {macro.sourceLabel} <ArrowUpRight aria-hidden size={16} />
            </a>
          )}
        </section>
      )}
      {event.ticker && (
        <Action wide href={`/tickers/${event.ticker}`}>
          Open {event.ticker}
        </Action>
      )}
      <ListCard label="More about this event">
        <OpeningRow name="How much it matters" second={`${importance} importance`}>
          <KeyValueLine label="Importance" value={importance} />
          {risk ? <KeyValueLine label="Event risk" value={risk.charAt(0).toUpperCase() + risk.slice(1)} /> : null}
        </OpeningRow>
        {/* Not in the render: the link to the source and when it was read, one tap deeper. */}
        {linked && (
          <OpeningRow name="Where this date is from">
            <SourceLink name={linked.name} href={linked.url} readAt={linked.readAt} readDay={linked.dayOnly} className="max-w-full flex-wrap !px-0 !text-xs" />
          </OpeningRow>
        )}
      </ListCard>
      <SourceLine words={source === 'sample' ? 'Sample set - not live events' : sourceWords(event) ?? undefined} />
    </DetailDrawer>
  );
}
