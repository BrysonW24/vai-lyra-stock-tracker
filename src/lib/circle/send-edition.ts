import { randomUUID } from 'node:crypto';
import { BRIEFINGS_ONLY, SYDNEY } from '@/lib/notifications/briefing-mode';
import { withProvenTelegram } from '@/lib/notifications/chat-proof';
import { isWithinQuietHours } from '@/lib/notifications/router';
import type { sendTelegramMessage } from '@/lib/notifications/telegram';
import { visibleText } from '@/lib/notifications/telegram-templates';
import type { SupabaseLike } from '@/lib/subscribe-store';
import type { MarketQuote } from '@/lib/market/quote';
import type { LiveFiling } from '@/lib/sec/filings-live';
import type { WorldSnapshot } from '@/lib/world/compute';
import type { Headline } from '@/lib/world/news';
import { currentEdition, type Inputs, type Scan } from './briefing-edition';
import { composeRead, READ_CHARS, visibleLength } from './daily-read';
import type { PulseInputs } from './pulse-inputs';

/** Room for Telegram's own words on both tries, and no more. */
const ERROR_CHARS = 500;

interface IO {
  client: SupabaseLike;
  now: () => number;
  send: typeof sendTelegramMessage;
  headlines: (ms: number) => Promise<Headline[]>;
  world: (ms: number) => Promise<WorldSnapshot>;
  filings: (ms: number) => Promise<LiveFiling[]>;
  asx: (ms: number) => Promise<MarketQuote[]>;
  /** Company moves, government contracts and theme ranks. A read without them leaves those sections out. */
  pulse?: (ms: number) => Promise<PulseInputs>;
  app: string;
}
interface Reader {
  user_id: string;
  telegram_enabled: boolean;
  alert_mode: string;
  mute_all: boolean;
  muted_until: string | null;
  quiet_hours_enabled: boolean;
  quiet_start: string;
  quiet_end: string;
  muted_symbols: string[] | null;
  muted_themes: string[] | null;
}
async function rows<T>(query: PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const { data, error } = await query;
  if (error || !Array.isArray(data)) throw new Error('unreadable');
  return data;
}

async function optedIn(client: SupabaseLike, ms: number) {
  const prefs = await rows<Reader>(
    client
      .from('user_alert_preferences')
      .select(
        'user_id,telegram_enabled,alert_mode,mute_all,muted_until,quiet_hours_enabled,quiet_start,quiet_end,muted_symbols,muted_themes',
      )
      .eq('frequency', BRIEFINGS_ONLY)
      .eq('timezone', SYDNEY)
      .limit(2),
  );
  // Single-account rollout. Never expand the audience through an ambiguous match.
  if (prefs.length > 1) throw new Error('ambiguous');
  const pref = prefs[0];
  if (
    !pref ||
    pref.mute_all !== false ||
    pref.alert_mode === 'muted' ||
    pref.telegram_enabled !== true ||
    (pref.muted_until && !(Date.parse(pref.muted_until) <= ms)) ||
    (pref.quiet_hours_enabled &&
      isWithinQuietHours(new Date(ms), pref.quiet_start.slice(0, 5), pref.quiet_end.slice(0, 5), SYDNEY))
  )
    return null;
  const channels = await rows<{ channel_type: string; destination: string }>(
    client
      .from('notification_channels')
      .select('channel_type,destination')
      .eq('user_id', pref.user_id)
      .eq('channel_type', 'telegram')
      .eq('is_verified', true)
      .eq('is_active', true),
  );
  const proven = await withProvenTelegram(client, pref.user_id, channels);
  const chat = proven[0]?.destination;
  return proven.length === 1 && chat && /^[1-9]\d+$/.test(chat) ? { pref, chat } : null;
}

/** Every scanned name at one hourly bar: the newest before `before`. */
async function scanAt(client: SupabaseLike, before: number): Promise<Scan[]> {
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
  return rows<Scan>(
    client
      .from('stock_signals')
      .select('symbol,candle_time,signal_status,signal_score,raw_payload')
      .eq('timeframe', '1h')
      .eq('candle_time', bar.candle_time)
      .limit(500),
  );
}

/**
 * The latest bar, and the last bar of the session before it: a US session's hourly bars span six and a
 * half hours, so the newest bar at least twelve hours older is the previous session's close.
 */
async function recentScan(client: SupabaseLike, ms: number): Promise<{ scans: Scan[]; prior: Scan[] }> {
  const scans = await scanAt(client, ms);
  const last = scans[0]?.candle_time;
  const prior = last ? await scanAt(client, Date.parse(last) - 12 * 3_600_000) : [];
  return { scans, prior };
}

const sydneyDate = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: SYDNEY });
const plusDays = (ms: number, n: number) => sydneyDate(ms + n * 86_400_000);

async function sources(io: IO, ms: number, slot: 'morning' | 'noon' | 'evening', user: string): Promise<Omit<Inputs, 'previous'>> {
  const { client } = io;
  const optional = <T>(query: PromiseLike<{ data: T[] | null; error: unknown }>) => rows<T>(query).catch(() => [] as T[]);
  const today = sydneyDate(ms);
  const [asx, pulse, world, headlines, stored, tagged, reports, scan, filings, awards, holdings, watched, companies, events, earnings, calendar, ipos, mood] = await Promise.all([
    slot === 'evening' ? io.asx(ms).catch(() => []) : [],
    slot === 'morning' && io.pulse ? io.pulse(ms).catch(() => ({})) : {},
    io.world(ms).catch(() => null),
    io.headlines(ms).catch(() => []),
    optional<{ title: string; source: string; url: string; published_at: string }>(
      client
        .from('news_items')
        .select('title,source,url,published_at')
        .gte('published_at', new Date(ms - 30 * 3_600_000).toISOString())
        .order('published_at', { ascending: false })
        .limit(100),
    ),
    // The same stories with the companies named in them, as the news worker tagged them.
    optional<{ articles: Array<{ headline?: string; source?: string; url?: string; published_at?: string; tickers?: string[] }> | null }>(
      client.from('news_tag_snapshot').select('articles').limit(1),
    ),
    io.filings(ms).catch(() => []),
    recentScan(client, ms).catch(() => ({ scans: [], prior: [] })),
    optional<Inputs['filings'][number]>(
      client
        .from('investor_filings')
        .select('manager_id,period_end,filing_date,form,cik,accession,positions')
        .order('filing_date', { ascending: false })
        .limit(32),
    ),
    optional<Inputs['awards'][number]>(
      client
        .from('gov_awards')
        .select('agency,recipient,tickers,award_date,amount_text,source_url')
        .order('award_date', { ascending: false })
        .limit(40),
    ),
    // The reader's own names: symbols and the level they set, nothing about their size.
    optional<{ symbol: string }>(client.from('portfolio_positions').select('symbol').eq('user_id', user).eq('is_active', true).limit(50)),
    optional<{ symbol: string; target_price: number | null }>(
      client.from('watchlist_items').select('symbol,target_price').eq('user_id', user).eq('is_active', true).limit(50),
    ),
    optional<NonNullable<Inputs['companies']>[number]>(client.from('stock_tickers').select('symbol,company_name,industry').eq('is_active', true).limit(500)),
    optional<NonNullable<Inputs['events']>[number]>(
      client
        .from('market_events')
        .select('id,kind,subject,session_date,direction,move_pct,thread_day,detected_at')
        .gte('detected_at', new Date(ms - 36 * 3_600_000).toISOString())
        .limit(100),
    ),
    optional<{ symbol: string | null; ticker: string | null; event_date: string | null; source_name: string | null }>(
      client
        .from('company_events')
        .select('symbol,ticker,event_date,source_name')
        .eq('event_type', 'earnings')
        .gte('event_date', today)
        .lte('event_date', plusDays(ms, 14))
        .limit(500),
    ),
    optional<NonNullable<Inputs['calendar']>[number]>(
      client
        .from('market_calendar_events')
        .select('event_date,title,importance,source_name')
        .gte('event_date', today)
        .lte('event_date', plusDays(ms, 15))
        .limit(100),
    ),
    optional<NonNullable<Inputs['ipos']>[number]>(
      client
        .from('ipos')
        .select('symbol,company_name,ipo_date,exchange,status,offer_price')
        .gte('ipo_date', plusDays(ms, -7))
        .lte('ipo_date', plusDays(ms, 14))
        .limit(40),
    ),
    optional<{ fear_greed: number | null; payload: { fear_greed_label?: string } | null }>(
      client
        .from('market_context_snapshots')
        .select('fear_greed,payload')
        .gte('captured_at', new Date(ms - 36 * 3_600_000).toISOString())
        .order('captured_at', { ascending: false })
        .limit(1),
    ),
  ]);
  return {
    asx,
    world,
    reports,
    scans: scan.scans,
    prior: scan.prior,
    filings,
    awards,
    holdings: holdings.flatMap((r) => (r.symbol ? [r.symbol.toUpperCase()] : [])),
    watched: watched.flatMap((r) => (r.symbol ? [{ symbol: r.symbol.toUpperCase(), target_price: r.target_price }] : [])),
    companies,
    events,
    earnings: earnings.flatMap((r) => {
      const symbol = (r.symbol || r.ticker || '').toUpperCase();
      return symbol && r.event_date ? [{ symbol, date: r.event_date.slice(0, 10), source: r.source_name }] : [];
    }),
    calendar,
    ipos,
    mood: mood[0] ? { fear_greed: mood[0].fear_greed, label: mood[0].payload?.fear_greed_label ?? null } : null,
    ...pulse,
    // A story seen twice keeps its first copy, so the tagged ones come first.
    headlines: [
      ...(tagged[0]?.articles ?? []).flatMap((a) =>
        a.headline && a.source && a.url && a.published_at
          ? [{ headline: a.headline, source: a.source, url: a.url, at: a.published_at, symbols: a.tickers ?? [] }]
          : [],
      ),
      ...headlines,
      ...stored.map((r) => ({
        headline: r.title,
        source: r.source,
        url: r.url,
        at: r.published_at,
      })),
    ],
  };
}

export async function sendEdition(io: IO) {
  const ms = io.now();
  const window = currentEdition(ms);
  if (!window) return 'outside_window';
  const { client } = io;
  const reader = await optedIn(client, ms);
  if (!reader) return 'paused';
  const user = reader.pref.user_id;
  const key = `sydney-read/${window.date}/${window.slot}`;
  const recent = await rows<{ dedupe_key: string; payload?: { editionKeys?: string[] } }>(
    client
      .from('notification_events')
      .select('dedupe_key,payload')
      .eq('user_id', user)
      .eq('type', 'market_read')
      .gte('created_at', new Date(ms - 7 * 86_400_000).toISOString())
      .order('created_at', { ascending: false })
      .limit(30),
  );
  if (recent.some((r) => r.dedupe_key === key)) return 'already_claimed';
  const previous = new Set(recent.flatMap((r) => r.payload?.editionKeys ?? []));
  const data = await sources(io, ms, window.slot, user);
  const confirmed = await optedIn(client, io.now());
  if (
    !confirmed ||
    confirmed.pref.user_id !== user ||
    confirmed.chat !== reader.chat ||
    currentEdition(io.now())?.slot !== window.slot
  )
    return 'paused';
  const edition = composeRead(
    window,
    ms,
    { ...data, previous, mutedSymbols: confirmed.pref.muted_symbols ?? [], mutedThemes: confirmed.pref.muted_themes ?? [] },
    io.app,
  );
  if (!edition || visibleLength(edition.html) > READ_CHARS[window.slot]) return 'unavailable';

  // The unique (user_id, dedupe_key) index is the cross-instance claim. Never
  // release it on a timeout: Telegram may already have delivered the message.
  const body = visibleText(edition.html);
  const { data: event, error } = await client
    .from('notification_events')
    .insert({
      user_id: user,
      type: 'market_read',
      severity: 'low',
      title: edition.label,
      body,
      trigger_reason: 'Sydney briefing schedule',
      payload: { editionKeys: edition.keys },
      dedupe_key: key,
      idempotency_key: randomUUID(),
      created_at: new Date(ms).toISOString(),
    })
    .select('id')
    .single();
  if (error?.code === '23505') return 'already_claimed';
  if (error || !event?.id) throw new Error('claim_failed');
  const sent = await io.send(confirmed.chat, edition.html, `${event.id}:telegram`, {
    userId: user,
    eventId: event.id,
    parseMode: 'HTML',
    replyMarkup: {
      inline_keyboard: [
        [
          { text: 'Full read', url: `${io.app}/updates/read` },
          { text: 'Explore themes', url: `${io.app}/themes` },
        ],
      ],
    },
  });
  // Why it failed: the sender has already taken the bot token out of its reason.
  const failure = sent.status === 'sent' ? null : (sent.errorMessage ?? sent.status).slice(0, ERROR_CHARS);
  const { error: logError } = await client.from('notification_deliveries').insert({
    event_id: event.id,
    user_id: user,
    channel: 'telegram',
    status: failure === null ? 'sent' : 'failed',
    error_message: failure,
    idempotency_key: 'sydney-read/' + event.id + ':telegram',
    delivered_at: failure === null ? new Date(io.now()).toISOString() : null,
  });
  if (logError || failure !== null) throw new Error('check_delivery');
  return 'sent';
}
