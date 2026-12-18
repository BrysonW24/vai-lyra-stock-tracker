/**
 * The calendar Solo reads from main (founder, 18 Dec: "Yes, show it").
 *
 * Main serves its public event rows at GET /api/calendar/public. The public Solo site reads them server-side,
 * because Solo has no database of its own. Only public event fields cross: the date, kind, ticker, title,
 * importance, description and where the row was read from. Nothing tied to an account, a watchlist or a holding
 * goes either way, and Solo sends nothing about its reader to main.
 *
 * Only the Solo site at SOLO_ORIGIN asks main (host guard (a)). A keyless local copy keeps the demo tour's sample,
 * so a clone never calls the live site.
 */
import { z } from 'zod';
import { cacheGet, cacheSet } from '@/lib/cache';
import { PROD_ORIGIN, SOLO_ORIGIN } from '@/lib/community-contract';
import type { CalendarEvent } from '@/lib/calendar';
import type { CalendarDataset } from '@/lib/calendar-live';

export const PUBLIC_CALENDAR_PATH = '/api/calendar/public';

/** A loaded calendar is kept for half an hour; main is asked at most that often. */
const KEPT_SECONDS = 30 * 60;
/** After main did not answer, Solo waits this long before asking again, so a down main never slows every page. */
const RETRY_SECONDS = 2 * 60;
/** How long the time of the last good load is remembered, for the "could not be read" state. */
const LAST_READ_SECONDS = 14 * 86_400;
const TIMEOUT_MS = 3_000;
const KEY = 'calendar-public:v1';
const FAILED_KEY = 'calendar-public:v1:failed';
const LAST_READ_KEY = 'calendar-public:v1:last-read';

const sourceSchema = z.object({
  name: z.string().min(1).max(200),
  url: z.string().max(2_000).nullable(),
  readAt: z.string().max(40).nullable(),
  dayOnly: z.boolean().optional(),
});
const eventSchema = z.object({
  id: z.string().min(1).max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  type: z.enum(['earnings', 'ipo', 'product_launch', 'investor_day', 'conference', 'macro', 'options_expiry']),
  ticker: z.string().min(1).max(20).nullable(),
  title: z.string().min(1).max(300),
  importance: z.enum(['high', 'medium', 'low']),
  description: z.string().max(4_000).nullable().optional(),
  source: sourceSchema.optional(),
});
/** What main answers. Unknown fields are dropped, never shown. */
export const publicCalendarSchema = z.object({
  ok: z.literal(true),
  updatedAt: z.string().max(40).nullable(),
  events: z.array(eventSchema).max(2_000),
});

/** One event as main serves it: the public fields only, named one by one so nothing else can ride along. */
export function toPublicEvent(event: CalendarEvent): CalendarEvent {
  return {
    id: event.id,
    date: event.date,
    type: event.type,
    ticker: event.ticker,
    title: event.title,
    importance: event.importance,
    description: event.description ?? null,
    ...(event.source ? { source: { name: event.source.name, url: event.source.url, readAt: event.source.readAt, ...(event.source.dayOnly ? { dayOnly: true } : {}) } } : {}),
  };
}

/** Is this request for the public Solo site? A port or a forwarded list is read the same way. */
export function isSoloHost(host: string | null | undefined): boolean {
  const first = (host ?? '').split(',')[0]!.trim().toLowerCase().replace(/:\d+$/, '');
  return first !== '' && first === new URL(SOLO_ORIGIN).host;
}

interface Loaded {
  events: CalendarEvent[];
  updatedAt: string | null;
}

/**
 * Solo's calendar: main's public rows, kept for half an hour. When main does not answer, or answers with anything
 * but a valid calendar, it is a failed read, said as one with the time of the last good load. It is never the
 * sample set and never an empty week.
 */
export async function readCalendarFromMain(fetchImpl: typeof fetch = fetch, now: Date = new Date()): Promise<CalendarDataset> {
  const kept = await cacheGet<Loaded>(KEY);
  if (kept) return { events: kept.events, source: 'live', updatedAt: kept.updatedAt };
  if (!(await cacheGet<boolean>(FAILED_KEY))) {
    try {
      const response = await fetchImpl(`${PROD_ORIGIN}${PUBLIC_CALENDAR_PATH}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: 'no-store',
      });
      const parsed = response.ok ? publicCalendarSchema.safeParse(await response.json()) : null;
      if (parsed?.success) {
        const loaded: Loaded = { events: parsed.data.events, updatedAt: parsed.data.updatedAt };
        await cacheSet(KEY, loaded, KEPT_SECONDS);
        await cacheSet(LAST_READ_KEY, now.toISOString(), LAST_READ_SECONDS);
        return { events: loaded.events, source: 'live', updatedAt: loaded.updatedAt };
      }
    } catch {
      // A timeout or a network failure is a failed read, below.
    }
    await cacheSet(FAILED_KEY, true, RETRY_SECONDS);
  }
  const lastReadAt = await cacheGet<string>(LAST_READ_KEY);
  return { events: [], source: 'live', updatedAt: null, unavailable: true, lastReadAt: lastReadAt ?? null };
}
