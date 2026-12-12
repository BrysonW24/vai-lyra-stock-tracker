'use client';

import { useEffect, useState } from 'react';
import type { CalendarEvent } from '@/lib/calendar';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import type { DashboardData } from '@/types/scanner';
import { DataMark } from '@/components/phone/DataLabel';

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
  if (!names) return <p role="status" className="text-sm text-ink-2">Checking events for your names…</p>;
  if (names.length === 0) return <p className="text-sm text-ink-2">Add a name to your book or watchlist to see its next dated event.</p>;
  // Bundled calendar rows may appear only in the explicitly labelled demo tour.
  if (source === 'sample' && data.mode !== 'demo') return <p className="text-sm text-ink-2">No live calendar events available for your names.</p>;

  const symbols = new Set(names);
  const today = new Date().toISOString().slice(0, 10);
  const next = events
    .filter((event) => event.ticker && symbols.has(event.ticker) && event.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!next) return <p className="text-sm text-ink-2">No dated event for your names in the calendar window.</p>;
  const date = new Date(`${next.date}T12:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return <p className="text-sm text-ink-title">
    <time dateTime={next.date}>{date}</time> · <span className="font-mono font-semibold">{next.ticker}</span> · {next.title}
    {source === 'sample' && <span className="ml-2 inline-flex items-center gap-1 text-ink-2"><DataMark kind="sample" /> Demo event</span>}
  </p>;
}
