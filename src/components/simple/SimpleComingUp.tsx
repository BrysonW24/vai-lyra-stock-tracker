'use client';

import { useEffect, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import type { CalendarEvent } from '@/lib/calendar';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import type { DashboardData } from '@/types/scanner';
import { DataMark } from '@/components/phone/DataLabel';
import { SimpleSection } from '@/components/simple/SimpleSection';

/** The one line: how many of the reader's names have a date today, else the next one. */
export function comingUpLine(names: string[], events: CalendarEvent[], today: string): string {
  if (names.length === 0) return 'Add a name to see its next date';
  const mine = new Set(names);
  const ahead = events
    .filter((event) => event.ticker && mine.has(event.ticker) && event.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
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
export function SimpleComingUp({ data, events, source }: {
  data: DashboardData;
  events: CalendarEvent[];
  source: 'live' | 'sample';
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
  // Bundled calendar rows may appear only in the explicitly labelled demo tour.
  const unreadable = source === 'sample' && data.mode !== 'demo' && Boolean(names?.length);
  const line = !names
    ? 'Checking events for your names'
    : unreadable
      ? 'No live dates just now'
      : comingUpLine(names, events, new Date().toISOString().slice(0, 10));

  return (
    <SimpleSection
      title="Coming up"
      icon={CalendarDays}
      href="/calendar"
      linkLabel="Open calendar"
      sub={line}
      chip={source === 'sample' && data.mode === 'demo' && Boolean(names?.length) ? <DataMark kind="sample" /> : undefined}
    />
  );
}
