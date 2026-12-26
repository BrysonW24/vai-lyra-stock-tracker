'use client';

import { useEffect, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { SOLO_NO_CALENDAR, type CalendarEvent } from '@/lib/calendar';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import type { DashboardData } from '@/types/scanner';
import { newYorkDay } from '@/lib/live-signals';
import { Notice, TickerRow } from '@/components/ScreenKit';
import { companyLine } from '@/lib/home-words';
import { CalendarRead } from '@/components/calendar/CalendarRead';
import { DataMark } from '@/components/phone/DataLabel';
import { AskAbout } from '@/components/chat/AskAbout';
import { askComingUp } from '@/components/chat/card-questions';
import { SimpleSection } from '@/components/simple/SimpleSection';

function datesFor(names: string[], events: CalendarEvent[], today: string) {
  const mine = new Set(names);
  return events
    .filter((event): event is CalendarEvent & { ticker: string } => Boolean(event.ticker && mine.has(event.ticker) && event.date >= today))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** The one line: how many of the reader's names have a date today, else the next one. */
export function comingUpLine(names: string[], events: CalendarEvent[], today: string): string {
  if (names.length === 0) return 'Add a name to see its next date';
  const ahead = datesFor(names, events, today);
  const next = ahead[0];
  if (!next) return 'No dates for your names yet';
  const todays = ahead.filter((event) => event.date === today);
  if (todays.length > 0) {
    const count = new Set(todays.map((event) => event.ticker)).size;
    const kind = todays.every((event) => /earnings|results/i.test(event.title)) ? (count === 1 ? 'reports' : 'report') : (count === 1 ? 'has a date' : 'have a date');
    return `${count} ${count === 1 ? 'name' : 'names'} ${kind} today`;
  }
  const date = new Date(`${next.date}T12:00:00Z`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `Next: ${next.ticker} on ${date}`;
}

/** Only a dated event for a name the reader actually saved can be called "coming up". */
export function SimpleComingUp({ data, events, source, unavailable = false }: {
  data: DashboardData;
  events: CalendarEvent[];
  source: 'live' | 'sample';
  /** The live read failed: said as such, never as "nothing coming" for the reader's names. */
  unavailable?: boolean;
}) {
  const [localNames, setLocalNames] = useState<string[] | null>(null);
  useEffect(() => {
    const sync = () => setLocalNames([...new Set([
      ...loadLocalHoldings().map((item) => item.symbol),
      ...loadLocalWatchlist().map((item) => item.symbol),
    ])]);
    sync();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
    };
  }, []);

  const names = data.mode === 'supabase'
    ? [...data.portfolio.map((item) => item.symbol), ...data.watchlist.map((item) => item.symbol)]
    : localNames;
  // Solo has no calendar read at all: the same sentence as /calendar and the events card, not a fault.
  const soloNoCalendar = source === 'sample' && data.mode === 'solo';
  // Bundled calendar rows may appear only in the explicitly labelled demo tour.
  const unreadable = !soloNoCalendar && source === 'sample' && data.mode !== 'demo' && Boolean(names?.length);
  const today = newYorkDay(Date.now() / 1000);
  const nextDates = !data.unavailable && !unavailable && !soloNoCalendar && names && !unreadable ? datesFor(names, events, today).slice(0, 3) : [];
  const line = !names
    ? 'Checking events for your names'
    : soloNoCalendar
      ? SOLO_NO_CALENDAR
      : unavailable
        ? 'The calendar could not be read just now.'
        : unreadable
          ? 'No live dates just now'
          : comingUpLine(names, events, today);

  // With no names there is no date of theirs to open. When the line asks for a name, the arrow goes to where one is added.
  const noNames = names?.length === 0;
  const asksForName = noNames && !data.unavailable && !soloNoCalendar && !unavailable;

  return (
    <SimpleSection
      title="Coming up"
      icon={CalendarDays}
      href={asksForName ? '/watchlist#watch-rule' : noNames ? undefined : '/calendar'}
      linkLabel={asksForName ? 'Add a name to watch' : 'Open calendar'}
      sub={data.unavailable ? undefined : line}
      expandable={nextDates.length > 0}
      rows={nextDates.length > 0}
      chip={!data.unavailable && source === 'sample' && data.mode === 'demo' && Boolean(names?.length) ? <DataMark kind="sample" /> : undefined}
    >
      {data.unavailable ? <Notice kind="trouble" headline="Your dates did not load." /> : nextDates.length > 0 ? (
        <>
        <ul aria-label="Upcoming dates for your names">
          {nextDates.map((event) => {
            const symbol = event.ticker;
            const company = data.tickers.find((row) => row.symbol === symbol)?.companyName ?? symbol;
            const date = event.date === today ? 'Today' : new Date(`${event.date}T12:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
            const kind = event.type === 'ipo' ? 'IPO' : event.type.replaceAll('_', ' ');
            return <TickerRow key={event.id} symbol={symbol} company={companyLine(data, symbol, company)} value={date} sub={kind[0].toUpperCase() + kind.slice(1)} />;
          })}
        </ul>
        <CalendarRead events={nextDates} />
        <AskAbout ask={askComingUp(data)} />
        </>
      ) : null}
    </SimpleSection>
  );
}
