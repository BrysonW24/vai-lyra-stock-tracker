import { randomUUID } from 'node:crypto';
import { BRIEFINGS_ONLY, SYDNEY } from '@/lib/notifications/briefing-mode';
import { withProvenTelegram } from '@/lib/notifications/chat-proof';
import { recoveryOn, SEND_TIMEOUT_MS, taggedKind, tagReason } from '@/lib/notifications/delivery-kind';
import { isWithinQuietHours } from '@/lib/notifications/router';
import type { sendTelegramMessage } from '@/lib/notifications/telegram';
import { visibleText } from '@/lib/notifications/telegram-templates';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { currentEdition } from './briefing-edition';
import { composeRead, READ_CHARS, visibleLength } from './daily-read';
import { companyInputs, marketInputs, ownNames, rows, scanInputs, type LiveSources } from './read-sources';

/** Room for Telegram's own words on both tries, and no more. */
const ERROR_CHARS = 500;

/** The longest wait for Telegram's answer: a slow yes or no beats a fast "nobody knows". */
const READ_WAIT_MS = 20_000;
/** The job is stopped at 60 seconds (maxDuration, api/notifications/briefings). The last 5 are for the record. */
const SENT_BY_MS = 55_000;

/**
 * How long this read may wait, given how long it has taken so far. There is one chat, and at most two
 * sends to it (formatted, then plain if Telegram refuses the markup), so each may have half of what is
 * left. Never under the usual 8 seconds.
 */
export function readWait(elapsedMs: number): number {
  return Math.max(SEND_TIMEOUT_MS, Math.min(READ_WAIT_MS, Math.floor((SENT_BY_MS - elapsedMs) / 2)));
}

interface IO extends LiveSources {
  client: SupabaseLike;
  now: () => number;
  send: typeof sendTelegramMessage;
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

/**
 * The reads that reached the reader. One that failed to send showed nothing, so what it held (a listing,
 * a contract, a story) is still new to them. When the deliveries cannot be read, every read counts as
 * shown: repeating nothing matters more than recovering a failed read's lines.
 */
export async function delivered<T extends { id: string }>(client: SupabaseLike, reads: T[]): Promise<T[]> {
  if (!reads.length) return reads;
  try {
    const sent = await rows<{ event_id: string }>(
      client
        .from('notification_deliveries')
        .select('event_id')
        .in('event_id', reads.map((r) => r.id))
        .eq('channel', 'telegram')
        .eq('status', 'sent'),
    );
    const ids = new Set(sent.map((r) => r.event_id));
    return reads.filter((r) => ids.has(r.id));
  } catch {
    return reads;
  }
}

export interface PastRead {
  id: string;
  dedupe_key: string;
  created_at?: string | null;
  payload?: { editionKeys?: string[] } | null;
}

/** One reader's reads of the last seven days, newest first. */
export const recentReads = (client: SupabaseLike, user: string, ms: number) =>
  rows<PastRead>(
    client
      .from('notification_events')
      .select('id,dedupe_key,payload,created_at')
      .eq('user_id', user)
      .eq('type', 'market_read')
      .gte('created_at', new Date(ms - 7 * 86_400_000).toISOString())
      .order('created_at', { ascending: false })
      .limit(30),
  );

/**
 * The chat that already has today's Sydney read for this slot, or null. The friends read leaves that
 * chat out, so nobody gets a morning or an evening twice. A Sydney read that failed to send does not
 * count, so the friends read still reaches them. Any failed lookup is "nobody".
 */
export async function sydneyReadGone(client: SupabaseLike, slot: 'morning' | 'evening', date: string, ms: number): Promise<string | null> {
  try {
    const reader = await optedIn(client, ms);
    if (!reader) return null;
    const reads = await rows<{ id: string }>(client.from('notification_events').select('id').eq('user_id', reader.pref.user_id).eq('dedupe_key', `sydney-read/${date}/${slot}`).limit(1));
    const sent = reads.length ? await rows<{ event_id: string }>(client.from('notification_deliveries').select('event_id').in('event_id', reads.map((r) => r.id)).eq('channel', 'telegram').eq('status', 'sent')) : [];
    return sent.length ? reader.chat : null;
  } catch {
    return null;
  }
}

/**
 * Whether a claimed slot may be tried once more: its one and only delivery row is a refusal that is
 * safe to retry. An unknown outcome, a second row of any kind, or a failed lookup all mean no.
 */
async function refusedOnce(client: SupabaseLike, eventId: string): Promise<boolean> {
  try {
    const tries = await rows<{ channel: string; status: string; error_message: string | null }>(
      client.from('notification_deliveries').select('channel,status,error_message').eq('event_id', eventId).limit(5),
    );
    const only = tries[0];
    return tries.length === 1 && only?.channel === 'telegram' && only.status === 'failed' && taggedKind(only.error_message) === 'refused_retry';
  } catch {
    return false;
  }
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
  const recent = await recentReads(client, user, ms);
  const claimed = recent.find((r) => r.dedupe_key === key);
  const recovery = recoveryOn();
  // The slot claim is never given back. The ten-past firing may adopt it once, only after a refusal.
  if (claimed && !(recovery && (await refusedOnce(client, claimed.id)))) return 'already_claimed';
  const previous = new Set((await delivered(client, recent)).flatMap((r) => r.payload?.editionKeys ?? []));
  // Only the morning has room for company moves and contracts, and they are its slowest read.
  const [market, scan, company, own] = await Promise.all([
    marketInputs(window.slot === 'morning' ? io : { ...io, pulse: undefined }, ms),
    scanInputs(client, ms),
    companyInputs(client, ms),
    ownNames(client, user),
  ]);
  const data = { ...market, ...scan, ...company, ...own };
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
  const replyMarkup = {
    inline_keyboard: [
      [
        { text: 'Full read', url: `${io.app}/updates/read` },
        { text: 'Explore themes', url: `${io.app}/themes` },
      ],
    ],
  };
  if (claimed) return retryEdition(io, ms, claimed.id, user, confirmed.chat, edition, body, replyMarkup);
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
  const attemptedAt = new Date(io.now()).toISOString();
  const sent = await io.send(confirmed.chat, edition.html, `${event.id}:telegram`, { userId: user, eventId: event.id, parseMode: 'HTML', replyMarkup, timeoutMs: readWait(io.now() - ms) });
  // Why it failed: the sender has already taken the bot token out of its reason.
  const failure = sent.status === 'sent' ? null : (sent.errorMessage ?? sent.status).slice(0, ERROR_CHARS);
  const { error: logError } = await client.from('notification_deliveries').insert({
    event_id: event.id,
    user_id: user,
    channel: 'telegram',
    status: failure === null ? 'sent' : 'failed',
    error_message: failure === null || !recovery ? failure : tagReason(sent.failureKind ?? 'unknown', failure),
    idempotency_key: 'sydney-read/' + event.id + ':telegram',
    delivered_at: failure === null ? new Date(io.now()).toISOString() : null,
    // The message number is the only proof of delivery Lyra can hold.
    ...(recovery ? { provider_message_id: sent.providerMessageId ?? null, attempt: 1, attempted_at: attemptedAt } : {}),
  });
  if (logError || failure !== null) throw new Error('check_delivery');
  return 'sent';
}

/**
 * The one second try of a slot whose first try Telegram refused. The retry row is written before the
 * send and its key is unique per slot, so of two firings exactly one sends. It starts as "unknown":
 * a row left unfinished never reads as delivered, and never as safe to try a third time.
 */
async function retryEdition(
  io: IO,
  startedAt: number,
  eventId: string,
  user: string,
  chat: string,
  edition: { html: string; label: string; keys: string[] },
  body: string,
  replyMarkup: unknown,
) {
  const { client } = io;
  const retryKey = 'sydney-read/' + eventId + ':telegram:retry1';
  const { error: claimError } = await client.from('notification_deliveries').insert({
    event_id: eventId,
    user_id: user,
    channel: 'telegram',
    status: 'retrying',
    error_message: tagReason('unknown', 'second try started, outcome not recorded'),
    idempotency_key: retryKey,
    attempt: 2,
    attempted_at: new Date(io.now()).toISOString(),
  });
  if (claimError) return 'already_claimed';
  // What this try shows, so the next read does not repeat it. Losing this write loses nothing sent.
  await client.from('notification_events').update({ title: edition.label, body, payload: { editionKeys: edition.keys } }).eq('id', eventId);
  const sent = await io.send(chat, edition.html, `${eventId}:telegram:retry1`, { userId: user, eventId, parseMode: 'HTML', replyMarkup, attempt: 2, timeoutMs: readWait(io.now() - startedAt) });
  const failure = sent.status === 'sent' ? null : (sent.errorMessage ?? sent.status).slice(0, ERROR_CHARS);
  const { error: logError } = await client
    .from('notification_deliveries')
    .update({
      status: failure === null ? 'sent' : 'failed',
      error_message: failure === null ? null : tagReason(sent.failureKind ?? 'unknown', failure),
      provider_message_id: sent.providerMessageId ?? null,
      delivered_at: failure === null ? new Date(io.now()).toISOString() : null,
    })
    .eq('idempotency_key', retryKey);
  if (logError || failure !== null) throw new Error('check_delivery');
  return 'sent';
}
