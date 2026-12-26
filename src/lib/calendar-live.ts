/**
 * Server-side calendar reads: the Supabase `company_events` + `market_calendar_events`
 * tables (filled by workers/events_worker) with the re-anchored sample set as
 * demo fallback. Same shape as ipos-live.ts and kept out of calendar.ts so that module
 * stays importable from client components.
 *
 * Fallback contract: never a throw to the page. With a database, a failed read says so (`unavailable`) and an empty
 * one is empty. With none, the public Solo site reads main's public rows (calendar-public.ts), and any other keyless
 * copy shows the sample set, which only the demo tour draws.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { headers } from 'next/headers';
import { unstable_rethrow } from 'next/navigation';
import { isSoloHost, readCalendarFromMain } from '@/lib/calendar-public';
import { env } from '@/lib/env';
import { isDemoIpoRow } from '@/lib/ipos-demo-rows';
import { fetchAllRows } from '@/lib/supabase/paging';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { CALENDAR_AHEAD_DAYS, getDemoCalendarEvents, type CalendarEvent, type EventImportance, type EventType } from '@/lib/calendar';

export interface CalendarDataset {
  events: CalendarEvent[];
  /** 'live' = rows from the events sync; 'sample' = bundled re-anchored seeds. */
  source: 'live' | 'sample';
  updatedAt: string | null;
  /** The live read failed - different from a calendar with nothing on it. */
  unavailable?: boolean;
  /** On Solo, when a read failed: when the calendar was last loaded from main, if it ever was. */
  lastReadAt?: string | null;
}

interface EventRow {
  event_id?: string;
  event_date?: string;
  event_type?: string;
  ticker?: string | null;
  title?: string;
  description?: string | null;
  importance?: string;
  source_name?: string | null;
  source_url?: string | null;
  read_at?: string | null;
}

/** The stored origin of a row, or nothing when none was recorded (older rows are never guessed). */
export function storedSource(row: { source_name?: string | null; source_url?: string | null; read_at?: string | null }): CalendarEvent['source'] | undefined {
  return row.source_name ? { name: row.source_name, url: row.source_url ?? null, readAt: row.read_at ?? null } : undefined;
}

const EVENT_TYPES: ReadonlySet<string> = new Set([
  'earnings', 'ipo', 'product_launch', 'investor_day', 'conference', 'macro', 'options_expiry',
]);
const IMPORTANCE: ReadonlySet<string> = new Set(['high', 'medium', 'low']);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function mapEventType(raw: string | undefined): EventType | null {
  if (!raw) return null;
  if (EVENT_TYPES.has(raw)) return raw as EventType;
  // Tolerated alias: schema comments describe 'economic_release' for scheduled data
  // prints (no writer emits it today) - render it as macro rather than dropping it.
  if (raw === 'economic_release') return 'macro';
  return null;
}

/** The event ids the nightly seed gives its RBA and Fed rows (workers/stock_scanner/macro_calendar.py). */
const SEEDED_SCHEDULE_ID = /^(rba-decision|rba-minutes|rba-chart-pack|fomc-decision)-\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

/**
 * Is this row's read a schedule check day rather than a real read? Only a seeded RBA or Fed row, whose read_at
 * is the day its list was checked, stored at midnight UTC (migration 119). Any other row, in any table, and a
 * seeded row with a real timed read, is a read at that moment and counts for the calendar's freshness.
 */
export function isScheduleCheckDay(row: Pick<EventRow, 'event_id' | 'read_at'>): boolean {
  if (!row.event_id || !SEEDED_SCHEDULE_ID.test(row.event_id)) return false;
  const at = Date.parse(row.read_at ?? '');
  return Number.isFinite(at) && at % DAY_MS === 0;
}

/**
 * Map a table row to the frontend shape; null when required fields are missing/invalid. A seeded RBA or Fed
 * row records the day its schedule was checked, not a time, so its source is day-only.
 */
export function mapEventRow(row: EventRow): CalendarEvent | null {
  const type = mapEventType(row.event_type);
  if (!row.event_id || !row.title || !type) return null;
  if (!row.event_date || !ISO_DATE_RE.test(row.event_date)) return null;
  return {
    id: row.event_id,
    date: row.event_date,
    type,
    ticker: row.ticker ?? null,
    title: row.title,
    importance: (IMPORTANCE.has(row.importance ?? '') ? row.importance : 'medium') as EventImportance,
    description: row.description ?? null,
    ...(storedSource(row) ? { source: { ...storedSource(row)!, ...(isScheduleCheckDay(row) ? { dayOnly: true } : {}) } } : {}),
  };
}

interface IpoEventRow {
  symbol?: string;
  company_name?: string;
  ipo_date?: string;
  category?: string | null;
  valuation_usd_m?: number | string | null;
  source_name?: string | null;
  source_url?: string | null;
  read_at?: string | null;
}

/** IPO listings live in the `ipos` table, not company_events - synthesize their calendar entries. */
function mapIpoEventRow(row: IpoEventRow): CalendarEvent | null {
  if (!row.symbol || !row.company_name) return null;
  if (!row.ipo_date || !ISO_DATE_RE.test(row.ipo_date)) return null;
  const valuation = typeof row.valuation_usd_m === 'string' ? Number(row.valuation_usd_m) : (row.valuation_usd_m ?? 0);
  return {
    id: `ipo-${row.symbol}-${row.ipo_date}`,
    date: row.ipo_date,
    type: 'ipo',
    ticker: row.symbol,
    title: `${row.company_name} IPO (${row.symbol})`,
    importance: Number.isFinite(valuation) && (valuation as number) >= 10000 ? 'high' : 'medium',
    ...(storedSource(row) ? { source: storedSource(row) } : {}),
  };
}

/**
 * All calendar events for the board: live tables when configured + populated,
 * re-anchored sample set otherwise. The window is BOUNDED [yesterday, +35d] and every row
 * in it is read, page by page: one ascending request stops at 1,000 rows, which in results
 * season would drop the latest dates without a word. IPO entries come from the `ipos` table (the worker writes IPOs
 * there, never to company_events), so live mode keeps the IPO event class the sample
 * set has. Rows are deduped by id across the three sources.
 */
export async function getCalendarEventsLive(now: Date = new Date()): Promise<CalendarDataset> {
  const supabase = await createSupabaseServerClient();
  if (supabase) return readCalendarRows(supabase, now);
  // No database: the public Solo site reads main's public rows; a local copy keeps the demo tour's sample.
  if (await onSoloHost()) return readCalendarFromMain(fetch, now);
  return { events: getDemoCalendarEvents(now), source: 'sample', updatedAt: null };
}

/**
 * The public rows for GET /api/calendar/public: the same read with a cookieless anon client, so no session is ever
 * read and every caller gets the same answer. Null when this deploy has no database (Solo, a local copy).
 */
export async function readPublicCalendarRows(now: Date = new Date()): Promise<CalendarDataset | null> {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return readCalendarRows(createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }), now);
}

/** Is this request for the public Solo site? Read from the request's own host, so no setting is needed. */
async function onSoloHost(): Promise<boolean> {
  try {
    const requested = await headers();
    return isSoloHost(requested.get('x-forwarded-host') ?? requested.get('host'));
  } catch (error) {
    // Next marks a page that reads the request as rendered per request by throwing; that must reach it.
    unstable_rethrow(error);
    // Outside a request (a script, a test): not the Solo site.
    return false;
  }
}

export async function readCalendarRows(supabase: Pick<SupabaseClient, 'from'>, now: Date): Promise<CalendarDataset> {
  // With Supabase configured the sample never stands in: empty is empty, a failure says so.
  const unavailable: CalendarDataset = { events: [], source: 'live', updatedAt: null, unavailable: true };

  try {
    const from = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const to = new Date(now.getTime() + CALENDAR_AHEAD_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const dated = (table: string) =>
      fetchAllRows<EventRow>((first, last) =>
        supabase.from(table).select('*').gte('event_date', from).lte('event_date', to).order('event_date').order('event_id').range(first, last),
      );
    const [company, market, ipos] = await Promise.all([
      dated('company_events'),
      // No writer fills this table yet (the worker upserts only company_events) - kept
      // because the schema ships it and a future macro provider lands here for free.
      dated('market_calendar_events'),
      supabase.from('ipos').select('symbol, company_name, ipo_date, valuation_usd_m, category, source_name, source_url, read_at').gte('ipo_date', from).lte('ipo_date', to).limit(200),
    ]);
    // Part of the dates would read as all of them, so a page that failed leaves the calendar unread.
    if (!company.complete || !market.complete) return unavailable;

    const mapped = [...company.rows, ...market.rows].map(mapEventRow).filter((e): e is CalendarEvent => e !== null);
    // IPO read failure only loses the IPO class, never the whole live board.
    const ipoEvents = ipos.error
      ? []
      : ((ipos.data ?? []) as IpoEventRow[]).filter((row) => !isDemoIpoRow(row)).map(mapIpoEventRow).filter((e): e is CalendarEvent => e !== null);
    const deduped = [...new Map([...mapped, ...ipoEvents].map((e) => [e.id, e])).values()];
    // The newest real read. A day-only schedule check has no time of day, so it never stands as "read at".
    const latestRead = deduped.reduce((latest, event) => {
      const readAt = event.source?.dayOnly ? NaN : Date.parse(event.source?.readAt ?? '');
      return Number.isFinite(readAt) ? Math.max(latest, readAt) : latest;
    }, -Infinity);
    const updatedAt = Number.isFinite(latestRead) ? new Date(latestRead).toISOString() : null;

    return {
      events: deduped.sort((a, b) => a.date.localeCompare(b.date)),
      source: 'live',
      updatedAt,
    };
  } catch {
    return unavailable;
  }
}
