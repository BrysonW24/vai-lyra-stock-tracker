/**
 * What the three Telegram reads and the Full read page are made from: the board and the news from their
 * own readers, the scan and the calendars from the database. Any part that cannot be read is empty, and
 * the sections built from it are left out.
 *
 * A copy with no database (Solo, or no keys) has a null client: it gets the board, the news and the
 * filings, and nothing else.
 */
import { SYDNEY } from '@/lib/notifications/briefing-mode';
import { MESSAGE_NEWS_NAMES, storedForMessages } from '@/lib/news/message-news';
import type { LiveFiling } from '@/lib/sec/filings-live';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { fetchAllRows } from '@/lib/supabase/paging';
import type { WorldSnapshot } from '@/lib/world/compute';
import type { Headline } from '@/lib/world/news';
import type { Inputs, Scan } from './briefing-edition';
import { usSession, type PulseInputs } from './pulse-inputs';

export interface LiveSources {
  client: SupabaseLike | null;
  headlines: (ms: number) => Promise<Headline[]>;
  world: (ms: number) => Promise<WorldSnapshot>;
  filings: (ms: number) => Promise<LiveFiling[]>;
  /** Company moves, government contracts and theme ranks. A read without them leaves those sections out. */
  pulse?: (ms: number) => Promise<PulseInputs>;
}

type Answer<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

export async function rows<T>(query: Answer<T>): Promise<T[]> {
  const { data, error } = await query;
  if (error || !Array.isArray(data)) throw new Error('unreadable');
  return data;
}

type Page = { order: (column: string, options?: { ascending: boolean }) => Page; range: (from: number, to: number) => PromiseLike<{ data: never[] | null; error: unknown }> };

/** Every row of a query, or a throw: a list cut short must not pass for the whole one. `query` puts it in a fixed order. */
export async function every<T>(query: () => Page, maxPages?: number): Promise<T[]> {
  const read = await fetchAllRows<T>((from, to) => query().range(from, to) as PromiseLike<{ data: T[] | null; error: unknown }>, maxPages ? { maxPages } : {});
  if (!read.complete) throw new Error('unreadable');
  return read.rows;
}

/** The rows, and whether the read failed: for a list whose being empty is told to the reader. */
async function listed<T>(client: SupabaseLike | null, query: (db: SupabaseLike) => Answer<T>): Promise<{ list: T[]; unread: boolean }> {
  try {
    return client ? { list: await rows<T>(query(client)), unread: false } : { list: [], unread: true };
  } catch {
    return { list: [], unread: true };
  }
}

/** The rows, or none when there is no database or the read failed. */
export const optional = async <T>(client: SupabaseLike | null, query: (db: SupabaseLike) => Answer<T>): Promise<T[]> => (await listed<T>(client, query)).list;

const sydneyDate = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: SYDNEY });
const plusDays = (ms: number, n: number) => sydneyDate(ms + n * 86_400_000);

/** Every scanned name at one hourly bar: the newest before `before`. */
export async function scanAt(client: SupabaseLike, before: number): Promise<Scan[]> {
  const [bar] = await rows<{ candle_time: string }>(
    client
      .from('stock_signals')
      .select('candle_time')
      .eq('timeframe', '1h')
      .lt('candle_time', new Date(before).toISOString())
      .order('candle_time', { ascending: false })
      .limit(1),
  );
  if (!bar) return [];
  return every<Scan>(() =>
    client
      .from('stock_signals')
      .select('symbol,candle_time,signal_status,signal_score,raw_payload')
      .eq('timeframe', '1h')
      .eq('candle_time', bar.candle_time)
      .order('symbol')
      .order('id'),
  );
}

/**
 * The latest bar, and the last bar of the session before it: a US session's hourly bars span six and a
 * half hours, so the newest bar at least twelve hours older is the previous session's close.
 */
export async function recentScan(client: SupabaseLike, ms: number): Promise<{ scans: Scan[]; prior: Scan[] }> {
  const scans = await scanAt(client, ms);
  const last = scans[0]?.candle_time;
  const prior = last ? await scanAt(client, Date.parse(last) - 12 * 3_600_000) : [];
  return { scans, prior };
}

export const scanInputs = (client: SupabaseLike, ms: number) => recentScan(client, ms).catch(() => ({ scans: [] as Scan[], prior: [] as Scan[] }));

type Reporting = { symbol: string | null; ticker: string | null; event_date: string | null; source_name: string | null };

/** The companies' names and when they report: every one of them, or none and said to be unread. */
export async function companyInputs(client: SupabaseLike | null, ms: number): Promise<Required<Pick<Inputs, 'companies' | 'earnings' | 'earningsUnread'>>> {
  const [companies, earnings] = await Promise.all([
    client
      ? every<NonNullable<Inputs['companies']>[number]>(() => client.from('stock_tickers').select('symbol,company_name,industry').eq('is_active', true).order('symbol')).catch(() => [])
      : [],
    // Furthest first: a read that keeps one date a company keeps the last it sees, which is then the soonest.
    client
      ? every<Reporting>(() =>
          client
            .from('company_events')
            .select('symbol,ticker,event_date,source_name')
            .eq('event_type', 'earnings')
            .gte('event_date', sydneyDate(ms))
            .lte('event_date', plusDays(ms, 14))
            .order('event_date', { ascending: false })
            .order('event_id'),
        ).catch(() => null)
      : null,
  ]);
  return {
    companies,
    earningsUnread: earnings === null,
    earnings: (earnings ?? []).flatMap((r) => {
      const symbol = (r.symbol || r.ticker || '').toUpperCase();
      return symbol && r.event_date ? [{ symbol, date: r.event_date.slice(0, 10), source: r.source_name }] : [];
    }),
  };
}

/**
 * The reader's own names: symbols and the level they set, nothing about their size. A read that lists every
 * holding asks for more of them than one that counts them.
 */
export async function ownNames(client: SupabaseLike | null, user: string, most = 50): Promise<Required<Pick<Inputs, 'holdings' | 'watched'>>> {
  const [holdings, watched] = await Promise.all([
    optional<{ symbol: string }>(client, (db) => db.from('portfolio_positions').select('symbol').eq('user_id', user).eq('is_active', true).limit(1000)),
    optional<{ symbol: string; target_price: number | null }>(client, (db) => db.from('watchlist_items').select('symbol,target_price').eq('user_id', user).eq('is_active', true).limit(50)),
  ]);
  return {
    // A row is a purchase, and a name is asked about once.
    holdings: [...new Set(holdings.flatMap((r) => (r.symbol ? [r.symbol.toUpperCase()] : [])))].slice(0, most),
    watched: watched.flatMap((r) => (r.symbol ? [{ symbol: r.symbol.toUpperCase(), target_price: r.target_price }] : [])),
  };
}

/** With no board to compare against, theme ranks may be this old and no older. */
const RANKS_KEPT_MS = 5 * 86_400_000;

/**
 * Theme ranks are worked from recorded closes. The US close is recorded about half an hour after the
 * bell, later than the markets that shut earlier in the day, and the recording can stop altogether
 * while the board goes on. The reads date the themes by the US shares on the board, so ranks whose US
 * figures run to an older close than those are left out and the board's own averages stand. With no
 * board, ranks older than five days are left out.
 */
export function freshRanks(pulse: PulseInputs, world: WorldSnapshot | null, ms: number): PulseInputs {
  const asOf = pulse.themesAsOf;
  if (!pulse.themeRanks || !asOf) return pulse;
  const floor = usSession(world) ?? new Date(ms - RANKS_KEPT_MS).toISOString().slice(0, 10);
  return asOf < floor ? { ...pulse, themeRanks: null } : pulse;
}

/** The newest stored stories of the last 30 hours that name one of the messages' own companies. */
async function storedNews(client: SupabaseLike | null, ms: number) {
  type Row = { title: string; source: string; url: string; published_at: string; created_at: string | null };
  const since = new Date(ms - 30 * 3_600_000).toISOString();
  const found = client ? await storedForMessages<Row>(client, 'title,headline,source,url,published_at,created_at', since).catch(() => null) : null;
  return (found ?? []).slice(0, 100);
}

/** The board, the news and the calendars: the same for every reader. */
export async function marketInputs(io: LiveSources, ms: number): Promise<Omit<Inputs, 'previous' | 'scans'>> {
  const { client } = io;
  const [live, world, headlines, stored, tagged, reports, events, calendar, ipos] = await Promise.all([
    io.pulse ? io.pulse(ms).catch((): PulseInputs => ({})) : ({} as PulseInputs),
    io.world(ms).catch(() => null),
    io.headlines(ms).catch(() => []),
    storedNews(client, ms),
    // The same stories with the companies named in them, as the news worker tagged them.
    optional<{ articles: Array<{ headline?: string; source?: string; url?: string; published_at?: string; tickers?: string[] }> | null }>(client, (db) =>
      db.from('news_tag_snapshot').select('articles').limit(1),
    ),
    io.filings(ms).catch(() => []),
    optional<NonNullable<Inputs['events']>[number]>(client, (db) =>
      db
        .from('market_events')
        .select('id,kind,subject,session_date,direction,move_pct,thread_day,detected_at')
        .gte('detected_at', new Date(ms - 36 * 3_600_000).toISOString())
        .limit(100),
    ),
    listed<NonNullable<Inputs['calendar']>[number]>(client, (db) =>
      db
        .from('market_calendar_events')
        .select('event_date,title,importance,source_name')
        .gte('event_date', sydneyDate(ms))
        .lte('event_date', plusDays(ms, 15))
        .limit(100),
    ),
    optional<NonNullable<Inputs['ipos']>[number]>(client, (db) =>
      db
        .from('ipos')
        .select('symbol,company_name,ipo_date,exchange,status,offer_price')
        .gte('ipo_date', plusDays(ms, -7))
        .lte('ipo_date', plusDays(ms, 14))
        .limit(40),
    ),
  ]);
  // A story is stored once and never rewritten, so its row's first time is when it reached Lyra.
  const firstStored = new Map<string, string>();
  for (const r of stored) if (r.created_at) for (const key of [r.url, r.title]) if (key && !firstStored.has(key)) firstStored.set(key, r.created_at);
  const storedAt = (url: string, headline: string) => firstStored.get(url) ?? firstStored.get(headline) ?? null;
  const pulse = freshRanks(live, world, ms);
  return {
    world,
    reports,
    events,
    calendar: calendar.list,
    calendarUnread: calendar.unread,
    ipos,
    ...pulse,
    // A story seen twice keeps its first copy, so the tagged ones come first. Like the stored ones, only those naming one
    // of the messages' 15 companies.
    headlines: [
      ...(tagged[0]?.articles ?? []).flatMap((a) =>
        a.headline && a.source && a.url && a.published_at && a.tickers?.some((ticker) => MESSAGE_NEWS_NAMES.has(ticker)) ? [{ headline: a.headline, source: a.source, url: a.url, at: a.published_at, symbols: a.tickers, storedAt: storedAt(a.url, a.headline) }] : [],
      ),
      ...headlines.map((h) => ({ ...h, storedAt: storedAt(h.url, h.headline) })),
      ...stored.map((r) => ({ headline: r.title, source: r.source, url: r.url, at: r.published_at, storedAt: r.created_at })),
    ],
  };
}
