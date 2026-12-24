'use client';

import { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import { DataMark } from '@/components/phone/DataLabel';
import { PlainRow } from '@/components/ScreenKit';
import { CalendarRead } from '@/components/calendar/CalendarRead';
import { SimpleEmpty, SimpleSection } from '@/components/simple/SimpleSection';
import { CATALYSTS, CATALYSTS_CURATED_AS_OF, scoreCatalyst, type CatalystCategory, type DateConfidence, type ScoredCatalyst } from '@/lib/catalysts';
import { macroEventMeta, marketDays, stillOnItsMarketDay, todayInMarketWords, type CalendarEvent } from '@/lib/calendar';
import { DEFAULT_DAY_ZONE } from '@/lib/local-day';
import { daysUntilInZone } from '@/lib/market-story/zone';
import { validTimezone } from '@/lib/timezone';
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

/** The seeded macro events by event-id prefix: when each is announced, and its plain name (its full title and time are on the calendar). */
const MACRO_INSTANT: Array<{ prefix: string; name: string; hour: number; minute: number; timeZone: string }> = [
  { prefix: 'rba-decision-', name: 'Reserve Bank decision', hour: 14, minute: 30, timeZone: 'Australia/Sydney' },
  { prefix: 'rba-minutes-', name: 'Reserve Bank minutes', hour: 11, minute: 30, timeZone: 'Australia/Sydney' },
  { prefix: 'rba-chart-pack-', name: 'Reserve Bank chart pack', hour: 11, minute: 30, timeZone: 'Australia/Sydney' },
  { prefix: 'fomc-decision-', name: 'US rate decision', hour: 14, minute: 0, timeZone: 'America/New_York' },
];

/** How far ahead the card looks: "None in the next two weeks" is only ever said of these days. */
const WINDOW_DAYS = 14;

interface LiveMoment {
  id: string;
  title: string;
  /** The calendar day it lands (YYYY-MM-DD), as the row names it. */
  date: string;
  /** Curated moments only: whether the date is confirmed, expected or rumoured. Calendar rows are dated. */
  confidence: DateConfidence;
  targetMs: number;
  /** A scheduled announcement with its own instant; otherwise the row is a date with no time. */
  timed: boolean;
  /** The row's type and ticker, for the market whose day dates it ("Today in New York"). */
  marketRow?: Pick<CalendarEvent, 'type' | 'ticker'>;
  /** Sort weight: curated moments carry the blended 0-100 heat score; calendar rows a fixed
   *  importance mapping. It picks which three show; it is never drawn. */
  heat: number;
  /** Where the row opens. Curated moments have no page of their own on Home, so they open nothing. */
  href?: string;
}

/**
 * Live calendar events -> countdown moments. Seeded macro events count down to their actual
 * announcement instant and go once it has passed. A date-only listing row stays until its own market's
 * day has ended: a US listing dated Friday is still to come on Saturday morning in Sydney. Company
 * results are not here: the reader's own are on Coming up, everyone's on the calendar. Any other
 * date-only row stays through the reader's day. Heat is a fixed mapping of the row's importance - no
 * inference.
 */
function liveMoments(events: CalendarEvent[], nowMs: number, zone: string): LiveMoment[] {
  const now = new Date(nowMs);
  const markets = marketDays(now);
  return events
    .filter((event) => event.type === 'macro' || event.type === 'ipo')
    .map((event) => {
      const instant = MACRO_INSTANT.find(({ prefix }) => event.id.startsWith(prefix));
      const keep = instant
        ? zonedTimeToMs(event.date, instant.hour, instant.minute, instant.timeZone) > nowMs
        : stillOnItsMarketDay(event, markets) || daysUntilInZone(event.date, now, zone) >= 0;
      return {
        keep,
        moment: {
          id: event.id,
          title: instant?.name ?? rowTitle(event),
          date: event.date,
          confidence: 'confirmed' as const,
          targetMs: instant
            ? zonedTimeToMs(event.date, instant.hour, instant.minute, instant.timeZone)
            : zonedTimeToMs(event.date, 0, 0, zone),
          timed: Boolean(instant),
          marketRow: { type: event.type, ticker: event.ticker },
          heat: event.importance === 'high' ? 88 : event.importance === 'medium' ? 68 : 50,
          href: '/calendar',
        },
      };
    })
    .filter(({ keep }) => keep)
    .map(({ moment }) => moment);
}

/** The row's name: the ticker once. "AIMUF Earnings" already names it, so it is not read "AIMUF: AIMUF Earnings". */
export function rowTitle(event: CalendarEvent): string {
  if (macroEventMeta(event) || !event.ticker) return event.title;
  return event.title.toUpperCase().includes(event.ticker.toUpperCase()) ? event.title : `${event.ticker}: ${event.title}`;
}

/** "3 days", "5 hrs", "Under an hour": a countdown in the unit a reader plans by. */
export function untilWords(targetMs: number, nowMs: number): string {
  const diff = Math.max(0, targetMs - nowMs);
  const days = Math.floor(diff / 86_400_000);
  if (days >= 1) return `${days} day${days === 1 ? '' : 's'}`;
  const hours = Math.floor(diff / 3_600_000);
  if (hours >= 1) return `${hours} hr${hours === 1 ? '' : 's'}`;
  return 'Under an hour';
}

/**
 * How long until a moment, in the unit a reader plans by. A date counts calendar days from the
 * reader's today: "Today", "1 day", then "3 days" (Friday to Monday is three days, whatever the
 * hour). A row the reader's day has passed and its market's has not is "Today in New York". A timed
 * announcement under a day away counts hours.
 */
export function countdownWords(
  moment: { date: string; targetMs: number; timed: boolean; marketRow?: Pick<CalendarEvent, 'type' | 'ticker'> },
  nowMs: number,
  zone: string,
): string {
  if (moment.timed && moment.targetMs - nowMs < 86_400_000) return untilWords(moment.targetMs, nowMs);
  const date = moment.timed ? localDay(moment.targetMs, zone) : moment.date;
  const days = daysUntilInZone(date, new Date(nowMs), zone);
  if (days < 0) return moment.marketRow ? todayInMarketWords(moment.marketRow) : 'Today';
  if (days === 0) return 'Today';
  return `${days} day${days === 1 ? '' : 's'}`;
}

function localDay(ms: number, zone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
}

/** The second line: the day, and how sure the date is when it is not confirmed. */
function whenLine(moment: LiveMoment): string {
  const day = formatSessionDay(moment.date) || moment.date;
  const sure = moment.confidence === 'confirmed' ? '' : moment.confidence === 'expected' ? ' · date expected' : ' · date rumoured';
  return `${day}${sure}`;
}

const TITLE = 'Countdown to big dates';

/** Of the hand-curated moments, the kinds this card is for: listings and the economy. */
const CURATED_KINDS: ReadonlySet<CatalystCategory> = new Set(['ipo', 'macro']);

/**
 * "Countdown to big dates" on Home (home-widgets-markets.html): central bank, data and listing dates in
 * the next two weeks, as kit rows: what it is, the day, and how long until it. The three with the most
 * heat are picked and shown soonest first. Research framing only.
 */
export function CatalystCountdown({
  events = [],
  calendarSource = 'sample',
  pageMode = 'demo',
  zone,
}: {
  events?: CalendarEvent[];
  /** Provenance of the calendar rows - sample seeds carry re-anchored, invented dates. */
  calendarSource?: 'live' | 'sample';
  /** The page's data mode - sample dates may only show on the demo tour. */
  pageMode?: 'demo' | 'solo' | 'supabase';
  /** The reader's zone; the browser's own when not given. Days are counted on the reader's calendar. */
  zone?: string;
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

  const readerZone = validTimezone(zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone) ?? DEFAULT_DAY_ZONE;
  // Two sources, one card: the hand-curated catalyst list plus the LIVE calendar
  // (seeded RBA/FOMC macro events, IPO listings).
  const near = (moment: LiveMoment) => daysUntilInZone(moment.timed ? localDay(moment.targetMs, readerZone) : moment.date, new Date(nowMs), readerZone) <= WINDOW_DAYS;
  const curated: LiveMoment[] = CATALYSTS.map((catalyst) => scoreCatalyst(catalyst, new Date(nowMs)))
    .filter((catalyst: ScoredCatalyst) => CURATED_KINDS.has(catalyst.category) && daysUntilInZone(catalyst.date, new Date(nowMs), readerZone) >= 0)
    .map((catalyst) => ({
      id: catalyst.id,
      title: catalyst.title,
      date: catalyst.date,
      confidence: catalyst.dateConfidence,
      targetMs: zonedTimeToMs(catalyst.date, 0, 0, readerZone),
      timed: false,
      heat: catalyst.heat,
    }));
  const featured: LiveMoment[] = [...curated, ...(useCalendar ? liveMoments(events, nowMs, readerZone) : [])]
    .filter(near)
    .sort((a, b) => (b.heat !== a.heat ? b.heat - a.heat : a.targetMs - b.targetMs))
    .slice(0, 3)
    .sort((a, b) => a.targetMs - b.targetMs);

  // The calendar holds dates and none of these kinds falls in the two weeks. A calendar with no dates at
  // all is not a clear one, so it says so below.
  if (featured.length === 0 && useCalendar && events.length > 0) return <SimpleSection {...frame} sub="None in the next two weeks" chip={calendarIsSample ? <DataMark kind="sample" /> : undefined} />;
  // No calendar was read. The card says so in the reader's words; how old the curated list is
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
          <PlainRow key={moment.id} name={moment.title} second={whenLine(moment)} value={countdownWords(moment, nowMs, readerZone)} href={moment.href} />
        ))}
      </ul>
      <CalendarRead
        events={useCalendar ? events.filter((event) => featured.some((moment) => moment.id === event.id)) : []}
        handKept={featured.some((moment) => curated.includes(moment)) ? CATALYSTS_CURATED_AS_OF : null}
      />
    </SimpleSection>
  );
}
