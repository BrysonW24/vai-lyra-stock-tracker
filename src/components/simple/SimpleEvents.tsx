'use client';

import { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { SOLO_NO_CALENDAR, SOLO_NO_CALENDAR_LINE, type CalendarEvent } from '@/lib/calendar';
import type { DashboardData } from '@/types/scanner';
import { DataMark } from '@/components/phone/DataLabel';
import { Notice, PlainRow, TickerRow } from '@/components/ScreenKit';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { companyLine } from '@/lib/home-words';
import { homeEvents } from '@/lib/home-events';
import { writtenDay } from '@/lib/local-day';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';

const CONFIDENCE = { confirmed: '', expected: 'date expected', rumored: 'date rumoured' } as const;

/**
 * "Events that could move a name" on Home (home-widgets-extras.html): dated events in the next seven days for the
 * scanned names, read from the stored calendar. The reader's own names come first, then the other scanned names, three
 * at most. Market-wide dates (rate decisions) are the countdown card's. The calendar is live, or sample on the demo tour
 * only, marked as such; an unreadable calendar says so rather than reading as an empty week, and Solo, which has no
 * calendar read, says that in one sentence. A row from the hand-kept
 * list says how old that list is.
 */
export function SimpleEvents({
  data,
  events,
  source,
  unavailable = false,
}: {
  data: DashboardData;
  events: CalendarEvent[];
  source: 'live' | 'sample';
  /** The live read failed: said as such, never drawn as an empty week. */
  unavailable?: boolean;
}) {
  const [localNames, setLocalNames] = useState<string[] | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const sync = () => setLocalNames([...new Set([...loadLocalHoldings().map((item) => item.symbol), ...loadLocalWatchlist().map((item) => item.symbol)])]);
    sync();
    setNow(new Date());
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
    };
  }, []);

  const frame = (sub: string | undefined, children?: React.ReactNode, sample = false, rows = false) => (
    <SimpleSection title="Events that could move a name" icon={CalendarClock} group="research" href="/calendar" linkLabel="Open calendar" sub={sub} chip={sample ? <DataMark kind="sample" /> : undefined} rows={rows}>
      {children}
    </SimpleSection>
  );
  if (data.unavailable) return frame(undefined, <Notice kind="trouble" headline="Events are unavailable just now." />);
  if (unavailable) return frame(undefined, <Notice kind="trouble" headline="The calendar could not be read just now." />);
  // Solo has no calendar read at all: one true sentence, not a fault.
  if (source === 'sample' && data.mode === 'solo') return frame(undefined, <Notice headline={SOLO_NO_CALENDAR} lines={[SOLO_NO_CALENDAR_LINE]} />);
  // Stored sample dates are invented: they may show on the demo tour, marked, and nowhere else.
  if (source === 'sample' && data.mode !== 'demo') return frame(undefined, <Notice kind="trouble" headline="The calendar could not be read just now." />);
  const names = data.mode === 'supabase' ? [...data.portfolio.map((item) => item.symbol), ...data.watchlist.map((item) => item.symbol)] : localNames;
  if (!now || !names) return frame(undefined);

  const read = homeEvents({ now, events, names, scanned: data.signals.map((signal) => signal.symbol) });
  const sample = source === 'sample';
  if (read.shown.length === 0) return frame('Nothing on the calendar this week', undefined, sample);

  const companies = new Map(data.signals.map((signal) => [signal.symbol, signal.companyName]));
  const age = read.listAgeShown ? `The hand-kept list was last updated ${writtenDay(read.curatedOn)}, ${read.curatedDaysAgo} days ago.` : null;
  return frame(
    'This week',
    <>
      <ul data-events>
        {read.shown.map((event) =>
          event.symbol ? (
            <TickerRow key={event.id} symbol={event.symbol} company={companyLine(data, event.symbol, companies.get(event.symbol) ?? event.symbol)} value={event.when} sub={event.kind} />
          ) : (
            <PlainRow key={event.id} name={event.title} value={event.when} second={[event.kind, event.confidence ? CONFIDENCE[event.confidence] : ''].filter(Boolean).join(' · ')} />
          ),
        )}
      </ul>
      {age && <p className="px-4 py-2 text-xs text-ink-3" data-list-age>{age}</p>}
    </>,
    sample,
    true,
  );
}
