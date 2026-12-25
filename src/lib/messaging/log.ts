/**
 * The per-person message log (board row 105): migrations 081 + 082. A row says that a message went,
 * when, on which channel, which rule or schedule sent it and why in a few words - never its text.
 *
 * Logging never changes a send: every function here swallows its own failures, and with the tables
 * not applied nothing is written and the reader says so.
 */
import { FAILURE_KINDS, type FailureKind } from '@/lib/notifications/delivery-kind';
import { randomUUID } from 'node:crypto';
import type { NotificationType } from '@/lib/notifications/types';
import { createSupabaseServiceClient } from '@/lib/supabase/server';

/** The parts of the Supabase client used here. */
export interface LogClient {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the query builder's chain is not worth restating
  from(table: string): any;
}

/** Why each type of message is sent. `named` ones add the single name they are about. */
export const REASONS: Record<NotificationType, { cause: 'rule' | 'schedule' | 'request'; text: string; named?: true }> = {
  signal_alert: { cause: 'rule', text: 'a scanner signal matched your alert settings', named: true },
  signal_followup: { cause: 'rule', text: 'a follow-up on an earlier signal alert', named: true },
  theme_breakout: { cause: 'rule', text: 'a theme alert' },
  small_cap_discovery: { cause: 'rule', text: 'the small-cap scan found a name', named: true },
  capital_event: { cause: 'rule', text: 'a macro and money alert' },
  investor_move: { cause: 'rule', text: 'a macro and money alert' },
  macro_event: { cause: 'rule', text: 'a macro and money alert' },
  portfolio_news: { cause: 'rule', text: 'news about a name you hold', named: true },
  portfolio_risk: { cause: 'rule', text: 'a risk check on your holdings', named: true },
  portfolio_price_move: { cause: 'rule', text: 'a price move in a name you hold', named: true },
  watchlist_price_move: { cause: 'rule', text: 'a price move on a name you watch', named: true },
  cgt_anniversary: { cause: 'rule', text: 'a holding is near its 12-month date', named: true },
  paper_trade_opened: { cause: 'rule', text: 'your practice account', named: true },
  paper_trade_closed: { cause: 'rule', text: 'your practice account', named: true },
  paper_trade_stop_hit: { cause: 'rule', text: 'your practice account', named: true },
  paper_approval_required: { cause: 'rule', text: 'your practice account needs your answer', named: true },
  paper_fill: { cause: 'rule', text: 'your practice account', named: true },
  paper_position_move: { cause: 'rule', text: 'your practice account', named: true },
  risk_blocked: { cause: 'rule', text: 'a safety check blocked a practice order', named: true },
  order_intent_created: { cause: 'rule', text: 'a practice order', named: true },
  order_approval_required: { cause: 'rule', text: 'an order is waiting for your answer', named: true },
  order_rejected: { cause: 'rule', text: 'a practice order was rejected', named: true },
  kill_switch_enabled: { cause: 'rule', text: 'the safety stop was switched on' },
  daily_digest: { cause: 'schedule', text: 'your daily summary' },
  weekly_report: { cause: 'schedule', text: 'the weekly report' },
  monthly_review: { cause: 'schedule', text: 'the monthly review' },
  quarterly_review: { cause: 'schedule', text: 'the quarterly review' },
  yearly_review: { cause: 'schedule', text: 'the yearly review' },
  ai_briefing: { cause: 'schedule', text: 'the evening AI briefing' },
  market_read: { cause: 'schedule', text: 'your morning and evening read' },
  goal_message: { cause: 'schedule', text: 'your goal, once a day' },
  test_notification: { cause: 'request', text: 'you asked for a test message' },
};

export type MessageEventKind = 'delivered' | 'rated' | 'muted' | 'stopped' | 'not_delivered';

/**
 * A send a worker tried and the channel did not accept is a row of its own, under its type's twin
 * (`daily_read_not_delivered`, workers/stock_scanner/message_log.py). It is not a message anyone got:
 * never a send to count, never the "latest message" a STOP or a mute belongs to.
 */
export const NOT_DELIVERED_SUFFIX = '_not_delivered';
export const wasNotDelivered = (row: { type?: unknown; cause?: unknown }): boolean =>
  String(row.type ?? '').endsWith(NOT_DELIVERED_SUFFIX) || String(row.cause ?? '').endsWith(NOT_DELIVERED_SUFFIX);

/** The reader's latest message that reached them on a channel. */
async function latestDelivered(client: LogClient, userId: string, channel: string): Promise<string | undefined> {
  const { data: newest } = await client.from('message_log').select('id, type').eq('user_id', userId).eq('channel', channel).order('sent_at', { ascending: false }).limit(1).maybeSingle();
  const first = newest as { id?: string; type?: string } | null;
  if (!first?.id || !wasNotDelivered(first)) return first?.id;
  // The newest row is a send that did not go: look past it for the last one that arrived.
  const { data } = await client.from('message_log').select('id, type').eq('user_id', userId).eq('channel', channel).order('sent_at', { ascending: false }).limit(20);
  return ((data ?? []) as { id: string; type: string }[]).find((row) => !wasNotDelivered(row))?.id;
}

export async function recordMessageEvent(client: LogClient, event: { messageId: string; userId: string; kind: MessageEventKind; value?: string }): Promise<void> {
  try {
    await client.from('message_events').insert({ message_id: event.messageId, user_id: event.userId, kind: event.kind, value: event.value ?? null });
  } catch {
    /* the log never gets in a message's way */
  }
}

/** The reader sent STOP after their latest message on this channel: that message is the one it is recorded against. */
export async function recordStopped(client: LogClient, userId: string, channel: string): Promise<void> {
  try {
    const messageId = await latestDelivered(client, userId, channel);
    if (messageId) await recordMessageEvent(client, { messageId, userId, kind: 'stopped' });
  } catch {
    /* the log never gets in a STOP's way */
  }
}

/**
 * The reader muted something from a message's buttons: recorded against their latest message on this channel,
 * the way a STOP is. The value says what went quiet - a ticker (`NVDA`) or a summary (`daily_digest`,
 * `weekly_report`), never words. The mute is saved before this runs, and this never changes it.
 */
export async function recordMuted(client: LogClient, userId: string, channel: string, what: string): Promise<void> {
  try {
    const value = what.slice(0, 24);
    const messageId = await latestDelivered(client, userId, channel);
    if (messageId && value) await recordMessageEvent(client, { messageId, userId, kind: 'muted', value });
  } catch {
    /* the log never gets in a mute's way */
  }
}

/**
 * A thumb on a written message: the rated message gets a log row of its own (keyed by the generation,
 * migration 099), and the latest rating is the one kept. Never the words, never changes the rating itself.
 */
export async function recordRated(client: LogClient, userId: string, channel: string, generationId: string, value: 'up' | 'down'): Promise<void> {
  try {
    const { data: found } = await client.from('message_log').select('id').eq('user_id', userId).eq('channel', channel).eq('generation_id', generationId).maybeSingle();
    let messageId = (found as { id?: string } | null)?.id;
    if (!messageId) {
      messageId = randomUUID();
      const { error } = await client.from('message_log').insert({
        id: messageId,
        user_id: userId,
        type: 'ai_message',
        channel,
        cause: 'schedule:ai_message',
        reason: 'a message from Lyra that you rated',
        generation_id: generationId,
      });
      if (error) return;
    }
    // The newest thumb replaces the old one, so a change of mind is one rating, not two.
    await client.from('message_events').delete().eq('message_id', messageId).eq('kind', 'rated');
    await recordMessageEvent(client, { messageId, userId, kind: 'rated', value });
  } catch {
    /* the log never gets in a rating's way */
  }
}

/** Called for every delivery the router records; only one a service accepted is logged. */
export async function logSend(client: LogClient, delivery: { eventId: string; userId: string; channel: string; status: string }): Promise<void> {
  if (delivery.status !== 'sent') return;
  try {
    const writer: LogClient = createSupabaseServiceClient() ?? client;
    const { data: event } = await client.from('notification_events').select('type, symbol').eq('id', delivery.eventId).maybeSingle();
    if (!event) return;
    const known = REASONS[event.type as NotificationType] ?? { cause: 'rule' as const, text: 'a Lyra alert' };
    const id = randomUUID();
    // One row per message per channel: a second device or a retry is refused by the unique key.
    const { error } = await writer.from('message_log').insert({
      id,
      user_id: delivery.userId,
      type: event.type,
      channel: delivery.channel,
      cause: `${known.cause}:${event.type}`,
      reason: known.named && event.symbol ? `${known.text} (${event.symbol})` : known.text,
      source_id: delivery.eventId,
    });
    if (!error) await recordMessageEvent(writer, { messageId: id, userId: delivery.userId, kind: 'delivered' });
  } catch {
    /* the log never gets in a message's way */
  }
}

export interface LoggedMessage {
  id: string;
  at: string;
  type: string;
  channel: string;
  cause: string;
  reason: string;
  /** notification_events id, for a screen that also shows what was said. */
  sourceId: string | null;
  events: { kind: MessageEventKind; value: string | null; at: string }[];
  /**
   * Set when this row is a send that did not go: `refused_retry`, `refused_final` or `unknown` (may have
   * arrived). `unknown` too when the row says not delivered and no event gives the kind. Null for a message
   * that was sent. `type` is then the message's own type, without the suffix.
   */
  notDelivered: FailureKind | null;
}

function failureOf(events: { kind: MessageEventKind; value: string | null }[]): FailureKind {
  const value = events.find((event) => event.kind === 'not_delivered')?.value;
  return FAILURE_KINDS.find((kind) => kind === value) ?? 'unknown';
}

export type MessageLogRead = { status: 'ok'; messages: LoggedMessage[] } | { status: 'not_applied' } | { status: 'unavailable' };

const missingTable = (code: string | undefined) => code === '42P01' || code === 'PGRST205';

/** The signed-in reader's own log, newest first. Pass their session client: row security holds them to it. */
export async function readMessageLog(client: LogClient, userId: string, limit = 100): Promise<MessageLogRead> {
  const log = await client.from('message_log').select('id, sent_at, type, channel, cause, reason, source_id').eq('user_id', userId).order('sent_at', { ascending: false }).limit(limit);
  if (log.error) return missingTable(log.error.code) ? { status: 'not_applied' } : { status: 'unavailable' };
  const rows = (log.data ?? []) as { id: string; sent_at: string; type: string; channel: string; cause: string; reason: string; source_id: string | null }[];
  if (rows.length === 0) return { status: 'ok', messages: [] };
  const next = await client.from('message_events').select('message_id, kind, value, at').eq('user_id', userId).in('message_id', rows.map((row) => row.id));
  if (next.error && !missingTable(next.error.code)) return { status: 'unavailable' };
  const events = (next.data ?? []) as { message_id: string; kind: MessageEventKind; value: string | null; at: string }[];
  return {
    status: 'ok',
    messages: rows.map((row) => ({
      id: row.id,
      at: row.sent_at,
      notDelivered: wasNotDelivered(row) ? failureOf(events.filter((event) => event.message_id === row.id)) : null,
      type: wasNotDelivered(row) ? row.type.slice(0, -NOT_DELIVERED_SUFFIX.length) : row.type,
      channel: row.channel,
      cause: row.cause,
      reason: row.reason,
      sourceId: row.source_id,
      events: events.filter((event) => event.message_id === row.id).map(({ kind, value, at }) => ({ kind, value, at })),
    })),
  };
}
