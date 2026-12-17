'use client';

import { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import { DataMark } from '@/components/phone/DataLabel';
import { PlainRow } from '@/components/ScreenKit';
import { SimpleEmpty, SimpleSection } from '@/components/simple/SimpleSection';
import { CATALYSTS, scoreCatalyst, type CatalystCategory, type DateConfidence, type ScoredCatalyst } from '@/lib/catalysts';
import { macroEventMeta, type CalendarEvent } from '@/lib/calendar';
import { formatSessionDay } from '@/lib/format';

/**
 * Epoch ms of a wall-clock time in an IANA zone (the RBA announces at 2:30pm SYDNEY,
 * which is UTC+10 or UTC+11 depending on the season - a fixed offset would drift an
 * hour for half the year). Standard two-pass trick: guess in UTC, measure the zone's
 * rendering of that guess, correct by the difference.
 */
function zonedTimeToMs(dateIso: string, hour: number, minute: number, timeZone: string): number {
  const [y, m, d] = dateIso.split('-').map(Number);
  const guess = Date.UTC(y, (m ?? 1) - 1, d ?? 1, hour, minute);
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(guess);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
    const rendered = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'));
    return guess - (rendered - guess);
  } catch {
    return guess;
  }
}

/** Announcement instants for the seeded macro events, by event-id prefix. */
const MACRO_INSTANT: Array<{ prefix: string; hour: number; minute: number; timeZone: string }> = [
  { prefix: 'rba-decision-', hour: 14, minute: 30, timeZone: 'Australia/Sydney' },
  { prefix: 'rba-minutes-', hour: 11, minute: 30, timeZone: 'Australia/Sydney' },
  { prefix: 'rba-chart-pack-', hour: 11, minute: 30, timeZone: 'Australia/Sydney' },
  { prefix: 'fomc-decision-', hour: 14, minute: 0, timeZone: 'America/New_York' },
];

interface LiveMoment {
  id: string;
  title: string;
  category: CatalystCategory;
  /** The calendar day it lands (YYYY-MM-DD), as the row names it. */
  date: string;
  /** Curated moments only: whether the date is confirmed, expected or rumoured. Calendar rows are dated. */
  confidence: DateConfidence;
  targetMs: number;
  /** Sort weight: curated moments carry the blended 0-100 heat score; calendar rows a fixed
   *  importance mapping. It picks which three show; it is never drawn. */
  heat: number;
  /** Where the row opens. Curated moments have no page of their own on Home, so they open nothing. */
  href?: string;
}

/**
 * Live calendar events -> countdown moments. Seeded macro events count down to their
 * actual announcement instant; date-only events (IPOs, earnings) target local midnight,
 * which is the honest reading of a date-only calendar row. Heat is a fixed mapping of
 * the row's importance - no inference.
 */
function liveMoments(events: CalendarEvent[], nowMs: number): LiveMoment[] {
  return events
    .filter((event) => event.type === 'macro' || event.type === 'ipo' || event.type === 'earnings')
    .map((event) => {
      const instant = MACRO_INSTANT.find(({ prefix }) => event.id.startsWith(prefix));
      const targetMs = instant
        ? zonedTimeToMs(event.date, instant.hour, instant.minute, instant.timeZone)
        : new Date(`${event.date}T00:00:00`).getTime();
      const category: CatalystCategory =
        event.type === 'ipo' ? 'ipo' : event.type === 'earnings' ? 'earnings' : 'macro';
      return {
        id: event.id,
        title: macroEventMeta(event) ? event.title : event.ticker ? `${event.ticker}: ${event.title}` : event.title,
        category,
        date: event.date,
        confidence: 'confirmed' as const,
        targetMs,
        heat: event.importance === 'high' ? 88 : event.importance === 'medium' ? 68 : 50,
        href: '/calendar',
      };
    })
    .filter((moment) => moment.targetMs > nowMs);
}

const CATEGORY_WORD: Record<CatalystCategory, string> = {
  ipo: 'Listing',
  funding: 'Funding',
  earnings: 'Earnings',
  product: 'Product',
  launch: 'Launch',
  regulatory: 'Regulation',
  macro: 'Economy',
};

/** "3 days", "5 hrs", "Under an hour": a countdown in the unit a reader plans by. */
export function untilWords(targetMs: number, nowMs: number): string {
  const diff = Math.max(0, targetMs - nowMs);
  const days = Math.floor(diff / 86_400_000);
  if (days >= 1) return `${days} day${days === 1 ? '' : 's'}`;
  const hours = Math.floor(diff / 3_600_000);
  if (hours >= 1) return `${hours} hr${hours === 1 ? '' : 's'}`;
  return 'Under an hour';
}

/** The second line: the day, what kind of date it is, and how sure the date is when it is not confirmed. */
function whenLine(moment: LiveMoment): string {
  const day = formatSessionDay(moment.date) || moment.date;
  const sure = moment.confidence === 'confirmed' ? '' : moment.confidence === 'expected' ? ' · date expected' : ' · date rumoured';
  return `${day} · ${CATEGORY_WORD[moment.category]}${sure}`;
}

const TITLE = 'Countdown to big dates';

/**
 * The next big dates - central bank decisions, listings, earnings and the hand-curated moments - as
 * kit rows: what it is, the day, and how long until it. The three with the most heat are picked
 * and shown soonest first. Research framing only.
 */
export function CatalystCountdown({
  events = [],
  calendarSource = 'sample',
  pageMode = 'demo',
}: {
  events?: CalendarEvent[];
  /** Provenance of the calendar rows - sample seeds carry re-anchored, invented dates. */
  calendarSource?: 'live' | 'sample';
  /** The page's data mode - sample dates may only show on the demo tour. */
  pageMode?: 'demo' | 'solo' | 'supabase';
}) {
  const [nowMs, setNowMs] = useState<number | null>(null);
  // Honesty rule (2026-08-11 audit): a countdown is a trade-around instant, so calendar
  // rows may only count down when they are LIVE - or on the demo tour, clearly marked. A real
  // deployment with no live calendar shows the curated editorial list alone.
  const useCalendar = calendarSource === 'live' || pageMode === 'demo';
  const calendarIsSample = useCalendar && calendarSource !== 'live';

  // Client-only clock, so the server and the first client render agree. The rows read in days and
  // hours, so a minute's tick is enough.
  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const frame = { title: TITLE, icon: Timer, group: 'discover' as const, href: '/calendar', linkLabel: 'Open the calendar' };
  // The same frame while the clock starts: no shimmer, nothing that jumps.
  if (nowMs === null) return <SimpleSection {...frame} />;

  // Two sources, one card: the hand-curated catalyst list plus the LIVE calendar
  // (seeded RBA/FOMC macro events, IPO listings, earnings).
  const curated: LiveMoment[] = CATALYSTS.map((catalyst) => scoreCatalyst(catalyst, new Date(nowMs)))
    .filter((catalyst: ScoredCatalyst) => catalyst.daysUntil >= 0)
    .map((catalyst) => ({
      id: catalyst.id,
      title: catalyst.title,
      category: catalyst.category,
      date: catalyst.date,
      confidence: catalyst.dateConfidence,
      targetMs: new Date(`${catalyst.date}T00:00:00`).getTime(),
      heat: catalyst.heat,
    }));
  const featured: LiveMoment[] = [...curated, ...(useCalendar ? liveMoments(events, nowMs) : [])]
    .sort((a, b) => (b.heat !== a.heat ? b.heat - a.heat : a.targetMs - b.targetMs))
    .slice(0, 3)
    .sort((a, b) => a.targetMs - b.targetMs);

  // No upcoming moments loaded. The card says so in the reader's words; how old the curated list is
  // belongs to the maintainers, not on the home screen (row 454, V4-132).
  if (featured.length === 0) {
    return (
      <SimpleSection {...frame}>
        <SimpleEmpty>No dates loaded yet. This is not a sign the calendar is clear.</SimpleEmpty>
      </SimpleSection>
    );
  }

  return (
    <SimpleSection {...frame} chip={calendarIsSample ? <DataMark kind="sample" /> : undefined} rows>
      <ul>
        {featured.map((moment) => (
          <PlainRow key={moment.id} name={moment.title} second={whenLine(moment)} value={untilWords(moment.targetMs, nowMs)} href={moment.href} />
        ))}
      </ul>
    </SimpleSection>
  );
}
