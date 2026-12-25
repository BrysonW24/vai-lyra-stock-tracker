import { DataMark } from '@/components/phone/DataLabel';
import { CardLoadFailure } from '@/components/CardErrorBoundary';
import Link from 'next/link';
import { CALENDAR_AHEAD_DAYS } from '@/lib/calendar';
import { readWords, sourceWords } from '@/components/calendar/words';
import { DEFAULT_DAY_ZONE } from '@/lib/local-day';
import { CalendarClock } from 'lucide-react';
import type { SignalRow } from '@/types/scanner';
import type { IntelligenceItem } from '@/lib/intelligence';
import type { CalendarEvent } from '@/lib/calendar';
import { TAP_INLINE } from '@/lib/tap';

function daysFromToday(isoDate: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${isoDate}T00:00:00`);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

function SampleChip() {
  return <DataMark kind="sample" />;
}

/** Where the earnings calendar came from; the More about screen draws it. */
export type CatalystSource = 'live' | 'sample' | 'unavailable';

export interface TickerIntelProps {
  signal: SignalRow;
  /** Ticker-relevant news from the live tables, or the bundled sample feed. */
  news: IntelligenceItem[];
  newsSource: 'live' | 'sample' | 'unavailable';
  /** When this company's own news was last read; that read covers seven days. Not given when it never was. */
  newsReadAt?: string | null;
  /** The page's own data mode - sample content may only render on the demo tour. */
  pageMode: 'demo' | 'solo' | 'supabase';
}

/** The next earnings date for a name, as the ticker page has always drawn it: live rows, chipped sample rows on the demo tour only, and a plain line for each state that is neither. */
export function NextCatalyst({ symbol, events, eventsSource, pageMode }: { symbol: string; events: CalendarEvent[]; eventsSource: CatalystSource; pageMode: TickerIntelProps['pageMode'] }) {
  const showSample = pageMode === 'demo';
  const showEvents = eventsSource === 'live' || (showSample && eventsSource === 'sample');
  const { nextEarnings, lastEarnings } = earningsFor(symbol, events);
  const dated = eventsSource === 'live' ? nextEarnings ?? lastEarnings : null;
  // Whose date it is and when it was read, from the event's own stored row; nothing when the row kept no source.
  const from = dated?.source ? (dated.source.readAt ? readWords([dated], null, DEFAULT_DAY_ZONE) : sourceWords(dated)) : null;
  return (
    <div className="rounded-cell border border-line-strong bg-panel p-2.5">
      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-accent">
        <CalendarClock size={12} /> Next catalyst
        {showEvents && eventsSource === 'sample' ? <SampleChip /> : null}
      </p>
      {eventsSource === 'unavailable' ? <CardLoadFailure message="Earnings calendar did not load." /> : !showEvents ? (
        <p className="mt-1 text-xs leading-snug text-ink-3">
          Live earnings calendar not connected - no date is shown rather than a sample one.
        </p>
      ) : nextEarnings ? (
        <p className="mt-1 text-xs leading-snug text-ink-title">
          {nextEarnings.title} - {nextEarnings.date}{' '}
          <span className="text-ink-3">
            ({daysFromToday(nextEarnings.date) === 0 ? 'today' : `in ${daysFromToday(nextEarnings.date)}d`})
          </span>
        </p>
      ) : lastEarnings ? (
        <p className="mt-1 text-xs leading-snug text-ink-2">
          Last reported: {lastEarnings.title} - {lastEarnings.date}{' '}
          <span className="text-ink-3">({Math.abs(daysFromToday(lastEarnings.date))}d ago)</span>
        </p>
      ) : (
        // Name the window and where the dates come from: a bare "no scheduled earnings" read as wrong
        // for a name that reports on a known cycle (row 426, V4-032).
        <p className="mt-1 text-xs leading-snug text-ink-3">
          No earnings date for {symbol} in the next {CALENDAR_AHEAD_DAYS} days of the calendar.{' '}
          <Link prefetch={false} href="/calendar" className={`text-accent underline underline-offset-2 ${TAP_INLINE}`}>
            Open the calendar
          </Link>
        </p>
      )}
      {from ? <p className="mt-1 text-xs text-ink-3" data-earnings-from>{from}</p> : null}
    </div>
  );
}

/** The next and the last reported earnings for a name from the calendar's events. */
export function earningsFor(symbol: string, events: CalendarEvent[]): { nextEarnings: CalendarEvent | null; lastEarnings: CalendarEvent | null } {
  const earnings = events.filter((e) => e.type === 'earnings' && e.ticker === symbol);
  const upcoming = earnings.filter((e) => daysFromToday(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  const past = earnings.filter((e) => daysFromToday(e.date) < 0).sort((a, b) => b.date.localeCompare(a.date));
  return { nextEarnings: upcoming[0] ?? null, lastEarnings: past[0] ?? null };
}

/** The one line under "Next earnings" on the More about screen. */
export function earningsLine(symbol: string, events: CalendarEvent[], eventsSource: CatalystSource, pageMode: TickerIntelProps['pageMode']): string {
  if (eventsSource === 'unavailable') return 'Did not load';
  const showEvents = eventsSource === 'live' || (pageMode === 'demo' && eventsSource === 'sample');
  if (!showEvents) return 'Calendar not connected';
  const { nextEarnings, lastEarnings } = earningsFor(symbol, events);
  if (nextEarnings) {
    const days = daysFromToday(nextEarnings.date);
    return `${nextEarnings.date} (${days === 0 ? 'today' : `in ${days}d`})`;
  }
  if (lastEarnings) return `Last reported ${lastEarnings.date} (${Math.abs(daysFromToday(lastEarnings.date))}d ago)`;
  return `No earnings date in the next ${CALENDAR_AHEAD_DAYS} days`;
}
