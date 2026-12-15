import { randomUUID } from 'node:crypto';
import { BRIEFINGS_ONLY, SYDNEY } from '@/lib/notifications/briefing-mode';
import { withProvenTelegram } from '@/lib/notifications/chat-proof';
import { isWithinQuietHours } from '@/lib/notifications/router';
import type { sendTelegramMessage } from '@/lib/notifications/telegram';
import type { SupabaseLike } from '@/lib/subscribe-store';
import type { MarketQuote } from '@/lib/market/quote';
import type { LiveFiling } from '@/lib/sec/filings-live';
import type { InstrumentMove } from '@/lib/world/compute';
import type { Headline } from '@/lib/world/news';
import { composeEdition, currentEdition, type Inputs, type Scan } from './briefing-edition';

interface IO {
  client: SupabaseLike;
  now: () => number;
  send: typeof sendTelegramMessage;
  headlines: (ms: number) => Promise<Headline[]>;
  moves: (ms: number) => Promise<InstrumentMove[]>;
  filings: (ms: number) => Promise<LiveFiling[]>;
  asx: (ms: number) => Promise<MarketQuote[]>;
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

async function recentScan(client: SupabaseLike, ms: number): Promise<Scan[]> {
  const [bar] = await rows<{ candle_time: string }>(
    client
      .from('stock_signals')
      .select('candle_time')
      .eq('timeframe', '1h')
      .lt('candle_time', new Date(ms).toISOString())
      .order('candle_time', { ascending: false })
      .limit(1),
  );
  if (!bar) return [];
  return rows<Scan>(
    client
      .from('stock_signals')
      .select('symbol,candle_time,signal_status,raw_payload')
      .eq('timeframe', '1h')
      .eq('candle_time', bar.candle_time)
      .limit(500),
  );
}

async function sources(io: IO, ms: number, slot: 'morning' | 'noon' | 'evening'): Promise<Omit<Inputs, 'previous'>> {
  const noon = slot === 'noon';
  const { client } = io;
  const [asx, moves, headlines, stored, reports, scans, filings, awards] = await Promise.all([
    slot === 'evening' ? io.asx(ms).catch(() => []) : [],
    io.moves(ms).catch(() => []),
    noon ? [] : io.headlines(ms).catch(() => []),
    noon
      ? []
      : rows<{ title: string; source: string; url: string; published_at: string }>(
          client
            .from('news_items')
            .select('title,source,url,published_at')
            .gte('published_at', new Date(ms - 30 * 3_600_000).toISOString())
            .order('published_at', { ascending: false })
            .limit(100),
        ).catch(() => []),
    io.filings(ms).catch(() => []),
    noon ? recentScan(client, ms) : [],
    rows<Inputs['filings'][number]>(
      client
        .from('investor_filings')
        .select('manager_id,period_end,filing_date,form,cik,accession,positions')
        .order('filing_date', { ascending: false })
        .limit(32),
    ).catch(() => []),
    rows<Inputs['awards'][number]>(
      client
        .from('gov_awards')
        .select('agency,recipient,tickers,award_date,amount_text,source_url')
        .order('award_date', { ascending: false })
        .limit(40),
    ).catch(() => []),
  ]);
  return {
    asx,
    moves,
    reports,
    scans,
    filings,
    awards,
    headlines: [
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
  const data = await sources(io, ms, window.slot);
  const confirmed = await optedIn(client, io.now());
  if (
    !confirmed ||
    confirmed.pref.user_id !== user ||
    confirmed.chat !== reader.chat ||
    currentEdition(io.now())?.slot !== window.slot
  )
    return 'paused';
  const edition = composeEdition(
    window,
    ms,
    { ...data, previous, mutedSymbols: confirmed.pref.muted_symbols ?? [], mutedThemes: confirmed.pref.muted_themes ?? [] },
    io.app,
  );
  if (!edition || edition.html.length > 3800) return 'unavailable';

  // The unique (user_id, dedupe_key) index is the cross-instance claim. Never
  // release it on a timeout: Telegram may already have delivered the message.
  const body = edition.html
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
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
  const sent = await io.send(confirmed.chat, edition.html, event.id + ':telegram', {
    userId: user,
    eventId: event.id,
    parseMode: 'HTML',
    replyMarkup: {
      inline_keyboard: [
        [
          {
            text: window.slot === 'noon' ? 'Open Radar' : 'Explore themes',
            url: io.app + (window.slot === 'noon' ? '/radar' : '/themes'),
          },
          { text: 'Manage', url: io.app + '/account/notifications' },
        ],
      ],
    },
  });
  const ok = sent.status === 'sent';
  const { error: logError } = await client.from('notification_deliveries').insert({
    event_id: event.id,
    user_id: user,
    channel: 'telegram',
    status: ok ? 'sent' : 'failed',
    idempotency_key: 'sydney-read/' + event.id + ':telegram',
    delivered_at: ok ? new Date(io.now()).toISOString() : null,
  });
  if (logError || !ok) throw new Error('check_delivery');
  return 'sent';
}
