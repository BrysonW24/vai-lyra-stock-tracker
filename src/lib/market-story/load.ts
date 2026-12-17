import type { DashboardData } from '@/types/scanner';
import type { MarketContextSnapshot } from '@/lib/market-context';
import type { CalendarDataset } from '@/lib/calendar-live';
import type { NewsNote, StoryCatalyst, StoryHeadline, StoryInputs, StorySignal, StorySnapshot } from './build-facts';
import type { CrossoverRead } from './crossovers';
import { ingestWorldEvents } from './world-events';

/** What the server sends: StoryInputs with plain-JSON values. The reader's browser adds the zone and composes. */
export type StoryPayload = Omit<StoryInputs, 'now' | 'timeZone'> & { now: string; mode: DashboardData['mode'] };

const upper = (s: string): string => s.toUpperCase();

/**
 * US cash-market holidays (NYSE full closes) and early closes (13:00 New York), 2026 to 2028.
 * Read from https://www.nyse.com/markets/hours-calendars on 2026-12-11 (the page lists 2026, 2027 and
 * 2028; New Year's Day 2028 falls on a Saturday and is not observed, so Friday 31 December 2027 trades).
 * Outside the list only weekends are skipped.
 */
const US_MARKET_HOLIDAYS = new Set([
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
  '2028-01-17', '2028-02-21', '2028-04-14', '2028-05-29', '2028-06-19', '2028-07-04', '2028-09-04', '2028-11-23', '2028-12-25',
]);
const NY = 'America/New_York';

function nyParts(d: Date): { date: string; minutes: number; weekday: string } {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: NY, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' }).formatToParts(d);
  const get = (t: string) => f.find((p) => p.type === t)?.value ?? '';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: (Number(get('hour')) % 24) * 60 + Number(get('minute')), weekday: get('weekday') };
}

export const isTradingDay = (date: string): boolean => {
  const [y, m, d] = date.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow !== 0 && dow !== 6 && !US_MARKET_HOLIDAYS.has(date);
};

export const shiftDay = (date: string, by: number): string => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + by)).toISOString().slice(0, 10);
};

/** Early closes (13:00 New York), same source and coverage as the holidays. */
const US_MARKET_HALF_DAYS = new Set(['2026-11-27', '2026-12-24', '2027-11-26', '2028-07-03', '2028-11-24']);
/** The last day the two lists are known for. Past it a holiday would count as a trading day. */
export const US_MARKET_CALENDAR_END = '2028-12-31';

/** The cash close on `date` (16:00 New York, 13:00 on a half-day), as an instant. */
export function closeOn(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const hour = US_MARKET_HALF_DAYS.has(date) ? 13 : 16;
  for (const hourUtc of [hour + 4, hour + 5]) {
    const candidate = new Date(Date.UTC(y, m - 1, d, hourUtc));
    if (nyParts(candidate).minutes === hour * 60) return candidate;
  }
  return new Date(Date.UTC(y, m - 1, d, hour + 5));
}

/**
 * The cutoff for headlines: the US close BEFORE the session the story describes. The session
 * described is the one now running or most recently closed (from 09:30 New York on a trading day;
 * before that, on a weekend or on a holiday, the last completed one). Headlines that could explain
 * its moves were published during it or after the close before it, so a headline older than that
 * close cannot be told as the reason. After today's close the session is today's and the cutoff is
 * yesterday's close; on a Monday morning in Sydney the session is Friday's and the cutoff Thursday's.
 * Holidays are known for 2026 and 2027 only; beyond that only weekends are skipped.
 */
export function previousUsClose(now: Date): string {
  const p = nyParts(now);
  let session = p.date;
  if (!isTradingDay(session) || p.minutes < 9 * 60 + 30) {
    session = shiftDay(session, -1);
    while (!isTradingDay(session)) session = shiftDay(session, -1);
  }
  let before = shiftDay(session, -1);
  while (!isTradingDay(before)) before = shiftDay(before, -1);
  return closeOn(before).toISOString();
}

/** The session the story describes (see previousUsClose), and whether its cash close has passed. */
export function storySession(now: Date): { date: string; closed: boolean } {
  const p = nyParts(now);
  let session = p.date;
  if (!isTradingDay(session) || p.minutes < 9 * 60 + 30) {
    session = shiftDay(session, -1);
    while (!isTradingDay(session)) session = shiftDay(session, -1);
  }
  return { date: session, closed: now.getTime() >= closeOn(session).getTime() };
}

/** The session the story tells, by its New York date: "Wed 16 Dec, at the US close", or "..., US session open" while it runs. */
export function sessionLine(now: Date): string {
  const { date, closed } = storySession(now);
  const [y, m, d] = date.split('-').map(Number);
  const day = new Intl.DateTimeFormat('en-AU', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(Date.UTC(y, m - 1, d))).replace(',', '');
  return `${day}, ${closed ? 'at the US close' : 'US session open'}`;
}

/** Where the news query starts: the cutoff, less a margin for a clock that is a little off. Not a fixed number of hours. */
export function newsSince(now: Date, marginHours = 2): string {
  return new Date(new Date(previousUsClose(now)).getTime() - marginHours * 3_600_000).toISOString();
}

export interface NewsRow { title: string | null; source: string | null; url: string | null; published_at: string | null }
/** UTC-day windows from `since` to `now`, newest first, at most `maxDays`. */
export function newsDayWindows(since: string, now: Date, maxDays = 10): Array<{ from: string; to: string }> {
  const out: Array<{ from: string; to: string }> = [];
  const floor = Date.parse(since);
  let to = now.getTime() + 1;
  while (to > floor && out.length < maxDays) {
    const dayStart = Math.floor((to - 1) / 86_400_000) * 86_400_000;
    const from = Math.max(dayStart, floor);
    out.push({ from: new Date(from).toISOString(), to: new Date(to).toISOString() });
    to = from;
  }
  return out;
}

/**
 * Headlines for the story, a day at a time. One query for the whole window and a limit would cut a
 * busy table at its newest rows and drop the session day that explains the move; each UTC day gets
 * its own newest-first limit instead. Expected volume is tens to low hundreds of outlet headlines a
 * day, so the limit is 200. A day that returns exactly the limit is said so (never silently cut), and
 * a day that cannot be read is logged (day and error text, no rows) and named in the notes, so the
 * story never presents a day it could not read as a quiet one.
 */
export const NEWS_PER_DAY_LIMIT = 200;
export async function fetchNewsByDay(
  query: (from: string, to: string, limit: number) => Promise<NewsRow[]>,
  since: string,
  now: Date,
  log: (message: string) => void = (m) => console.error(m),
): Promise<{ rows: NewsRow[]; notes: NewsNote[] }> {
  const windows = newsDayWindows(since, now);
  const notes: NewsNote[] = [];
  const days = await Promise.all(
    windows.map(async (w) => {
      const day = w.from.slice(0, 10); // UTC day, for the server log only
      const at = new Date((Date.parse(w.from) + Date.parse(w.to)) / 2).toISOString();
      try {
        const found = await query(w.from, w.to, NEWS_PER_DAY_LIMIT);
        if (found.length >= NEWS_PER_DAY_LIMIT) notes.push({ kind: 'cut', at, limit: NEWS_PER_DAY_LIMIT });
        return found;
      } catch (error) {
        log(`market-story: news query failed for ${day}: ${error instanceof Error ? error.message : 'unknown error'}`);
        notes.push({ kind: 'unread', at });
        return [] as NewsRow[];
      }
    }),
  );
  const seen = new Set<string>();
  const rows = days.flat().filter((row) => (row.url && !seen.has(row.url) ? (seen.add(row.url), true) : false));
  return { rows, notes: notes.sort((a, b) => (a.at ?? '').localeCompare(b.at ?? '')) };
}

export function snapshotForStory(snapshot: MarketContextSnapshot): StorySnapshot {
  return {
    capturedAt: snapshot.capturedAt,
    source: snapshot.source,
    regime: snapshot.regime,
    sp500ChangePct: snapshot.sp500ChangePct,
    nasdaqChangePct: snapshot.nasdaqChangePct,
    dowChangePct: snapshot.dowChangePct,
    vixPrice: snapshot.vixPrice,
    vixChangePct: snapshot.vixChangePct,
    oilChangePct: snapshot.oilChangePct,
    yield10yChangePct: snapshot.yield10yChangePct,
    goldChangePct: snapshot.goldChangePct,
  };
}

export function signalsForStory(data: DashboardData): StorySignal[] {
  return data.signals.map((s) => ({
    symbol: s.symbol,
    companyName: s.companyName,
    score: s.score,
    scoreDelta: s.scoreDelta,
    status: String(s.status),
    priceChange1d: s.priceChange1d,
    lastUpdated: s.lastUpdated,
    dataSource: s.sample || data.mode === 'demo' ? 'sample' : 'live',
  }));
}

export function catalystsForStory(calendar: CalendarDataset | null): StoryCatalyst[] {
  if (!calendar || calendar.unavailable) return [];
  return calendar.events.map((e) => ({
    id: e.id,
    title: e.title,
    date: e.date,
    dateConfidence: 'confirmed',
    tickers: e.ticker ? [upper(e.ticker)] : [],
    category: e.type,
    dataSource: calendar.source === 'live' ? 'live' : 'sample',
  }));
}

/** Only an https link is kept: a headline with no safe page to open cannot be traced, so it is not told. */
export function headlinesForStory(rows: Array<{ title: string | null; source: string | null; url: string | null; published_at: string | null }>): StoryHeadline[] {
  const out: StoryHeadline[] = [];
  for (const row of rows) {
    const { title, source, url, published_at: at } = row;
    if (!title || !source || !url || !at) continue;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:') continue;
    } catch {
      continue;
    }
    out.push({ headline: title, source, url, at });
  }
  return out;
}

export function payloadForStory(input: {
  now: Date;
  data: DashboardData;
  snapshot: MarketContextSnapshot | null;
  calendar: CalendarDataset | null;
  news: StoryHeadline[];
  newsNotes?: NewsNote[];
  crossoverRead?: CrossoverRead;
  /** Provider-neutral seam. No source adapter is configured or called by this function. */
  worldEventCandidates?: unknown;
}): StoryPayload {
  const { now, data, snapshot, calendar, news, newsNotes, crossoverRead } = input;
  const signedIn = data.mode === 'supabase' && !data.unavailable;
  return {
    now: now.toISOString(),
    mode: data.mode,
    snapshot: snapshot ? snapshotForStory(snapshot) : null,
    signals: data.unavailable ? [] : signalsForStory(data),
    held: signedIn ? data.portfolio.map((h) => upper(h.symbol)) : [],
    watched: signedIn ? data.watchlist.map((w) => upper(w.symbol)) : [],
    catalysts: catalystsForStory(calendar),
    headlines: news,
    official: [],
    crossovers: crossoverRead?.crossovers ?? [],
    worldEvents: ingestWorldEvents(input.worldEventCandidates, now),
    crossoverStatus: crossoverRead?.status ?? 'unconfigured',
    newsNotes: newsNotes ?? [],
    previousCloseAt: previousUsClose(now),
  };
}
