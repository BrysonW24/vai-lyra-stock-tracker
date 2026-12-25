/**
 * The message centre's read: what Lyra sent this account, newest first, and which rule or schedule
 * sent it. Built from the notification router's own record (notification_events, its deliveries and
 * opens), under the reader's session so row access holds them to their own rows. Nothing is
 * inferred: a message with no delivery on record is left out, and a failed read is `unavailable`.
 */
import { kindFromStored, reasonText, taggedKind } from '@/lib/notifications/delivery-kind';
import { isReaderLevel } from '@/lib/notifications/router';
import type { NotificationType } from '@/lib/notifications/types';

/** One line per message type, in the words after "Why:". A new type will not compile without one. */
export const SENT_BY: Record<NotificationType, string> = {
  signal_alert: 'rule - a scanner signal matched your alert settings',
  signal_followup: 'rule - a follow-up on an earlier signal alert',
  theme_breakout: 'rule - a theme alert',
  small_cap_discovery: 'rule - the small-cap scan found a name',
  capital_event: 'rule - a macro and money alert',
  investor_move: 'rule - a macro and money alert',
  macro_event: 'rule - a macro and money alert',
  portfolio_news: 'rule - news about a name you hold',
  portfolio_risk: 'rule - a risk check on your holdings',
  portfolio_price_move: 'rule - a price move in a name you hold',
  watchlist_price_move: 'rule - a price move on a name you watch',
  cgt_anniversary: 'rule - a holding is near its 12-month date',
  paper_trade_opened: 'rule - your practice account',
  paper_trade_closed: 'rule - your practice account',
  paper_trade_stop_hit: 'rule - your practice account',
  paper_approval_required: 'rule - your practice account needs your answer',
  paper_fill: 'rule - your practice account',
  paper_position_move: 'rule - your practice account',
  risk_blocked: 'rule - a safety check blocked a practice order',
  order_intent_created: 'rule - a practice order',
  order_approval_required: 'rule - an order is waiting for your answer',
  order_rejected: 'rule - a practice order was rejected',
  kill_switch_enabled: 'rule - the safety stop was switched on',
  daily_digest: 'schedule - your daily summary',
  weekly_report: 'schedule - the weekly report',
  monthly_review: 'schedule - the monthly review',
  quarterly_review: 'schedule - the quarterly review',
  yearly_review: 'schedule - the yearly review',
  ai_briefing: 'schedule - the evening AI briefing',
  market_read: 'schedule - your morning and evening read',
  goal_message: 'schedule - your goal, once a day',
  test_notification: 'you asked for a test message',
};

/** A level the reader set shares its type with other watchlist alerts, so it is told apart by its key. */
const LEVEL_WHY = 'rule - a price crossed a level you set';

/** `failed` was refused. `unconfirmed` may have arrived: nobody can say, so no screen may say it did not. */
export type Outcome = 'sent' | 'waiting' | 'failed' | 'unconfirmed';

/** Why a message is unconfirmed: no answer in time, an answer that settles nothing, or no reason on record. */
export type Doubt = 'no_answer' | 'unclear' | 'no_reason';

export interface SentMessage {
  id: string;
  at: string;
  title: string;
  body: string;
  /** The rule or schedule that sent it. */
  why: string;
  /** What set it off, when the record says more than the message itself. */
  detail: string | null;
  outcome: Outcome;
  /** Channels it reached (for `failed`, the ones that refused it; for `unconfirmed`, the ones in doubt). */
  channels: string[];
  /** Set when `unconfirmed`. The stored reason itself stays on the server. */
  doubt?: Doubt;
  /** True only when the record shows one try and no other can follow it. */
  notSentAgain?: boolean;
  opened: boolean;
}

export interface EventRow {
  id: string;
  type: string;
  title: string;
  body: string;
  trigger_reason: string | null;
  created_at: string;
  dedupe_key?: string | null;
}

export interface DeliveryRow {
  event_id: string;
  channel: string;
  status: string;
  error_message?: string | null;
  idempotency_key?: string | null;
  created_at?: string | null;
}

/**
 * The alert sweep's claim on its one second try (dispatch.ts). It stays `retrying` for good, and the try
 * writes a row of its own, so once that row is there the claim says nothing more.
 */
const settledClaim = (row: DeliveryRow, rows: DeliveryRow[]): boolean =>
  Boolean(row.idempotency_key?.endsWith(':claim:retry1')) &&
  rows.some((other) => other !== row && other.channel === row.channel && Boolean(other.idempotency_key?.endsWith(':retry1')));

/** What a send that was not accepted leaves open, or null when the channel plainly refused it. */
function doubtOf(row: DeliveryRow): Doubt | null {
  const reason = reasonText(row.error_message).trim();
  if (!reason) return 'no_reason';
  if (/timed out/i.test(reason)) return 'no_answer';
  // Only Telegram's reasons are written to be read back this way (delivery-kind.ts).
  return row.channel === 'telegram' && kindFromStored(row.error_message) === 'unknown' ? 'unclear' : null;
}

const DOUBTS: readonly Doubt[] = ['no_answer', 'unclear', 'no_reason'];

/** What is known about an unconfirmed message, and no more. */
export function doubtLine(doubt: Doubt | undefined, via: string): string {
  if (doubt === 'no_answer') return `May not have arrived: ${via} did not answer in time`;
  if (doubt === 'unclear') return `May not have arrived: ${via} gave no clear answer`;
  return 'No record that it arrived, and no reason was kept';
}

/** `router` and `held` are the router's own notes, not places a message can arrive. */
const REAL = (channel: string) => channel !== 'router' && channel !== 'held';

/** The sweep tries a failed send once more, inside a day of that send (dispatch.ts), not of the message: quiet hours can hold one overnight. */
const RETRY_DAY_MS = 24 * 60 * 60 * 1000;

/** One try on each channel, and none to come: the kind says it is never sent again, or its day has passed. */
function triedOnce(rows: DeliveryRow[], now: number): boolean {
  const failed = rows.filter((row) => row.status === 'failed');
  const again = rows.some((row) => row.status === 'retrying') || new Set(failed.map((row) => row.channel)).size < failed.length;
  const over = (row: DeliveryRow) => now - Date.parse(row.created_at ?? '') > RETRY_DAY_MS;
  return !again && failed.every((row) => over(row) || ['unknown', 'refused_final'].includes(taggedKind(row.error_message) ?? ''));
}

export function toMessages(events: EventRow[], deliveries: DeliveryRow[], openedIds: ReadonlySet<string>, now = Date.now()): SentMessage[] {
  const byEvent = new Map<string, DeliveryRow[]>();
  for (const row of deliveries) byEvent.set(row.event_id, [...(byEvent.get(row.event_id) ?? []), row]);

  return events.flatMap((event) => {
    const rows = byEvent.get(event.id) ?? [];
    const channelsWith = (status: string) => [...new Set(rows.filter((r) => REAL(r.channel) && r.status === status).map((r) => r.channel))];
    const sent = channelsWith('sent');
    const failed = channelsWith('failed');
    // A second try that never finished is still marked `retrying`. One doubt outweighs any refusal.
    const doubts = rows
      .filter((r) => REAL(r.channel) && (r.status === 'failed' || (r.status === 'retrying' && !settledClaim(r, rows))))
      .flatMap((r) => { const doubt = doubtOf(r); return doubt ? [{ channel: r.channel, doubt }] : []; });
    const doubt = DOUBTS.find((kind) => doubts.some((d) => d.doubt === kind));
    const inDoubt = [...new Set(doubts.filter((d) => d.doubt === doubt).map((d) => d.channel))];
    const waiting = rows.some((r) => r.channel === 'held' && (r.status === 'held' || r.status === 'releasing'));
    const outcome: Outcome | null = sent.length ? 'sent' : waiting ? 'waiting' : doubt ? 'unconfirmed' : failed.length ? 'failed' : null;
    if (!outcome) return [];
    const reason = event.trigger_reason?.trim();
    return [
      {
        id: event.id,
        at: event.created_at,
        title: event.title,
        body: event.body,
        why: isReaderLevel({ dedupeKey: event.dedupe_key ?? '' }) ? LEVEL_WHY : (SENT_BY[event.type as NotificationType] ?? 'a Lyra alert'),
        detail: reason && reason !== event.body.trim() ? reason : null,
        outcome,
        channels: outcome === 'sent' ? sent : outcome === 'failed' ? failed : outcome === 'unconfirmed' ? inDoubt : [],
        ...(outcome === 'unconfirmed' ? { doubt } : {}),
        ...((outcome === 'failed' || outcome === 'unconfirmed') && triedOnce(rows, now) ? { notSentAgain: true } : {}),
        opened: openedIds.has(event.id),
      },
    ];
  });
}

/**
 * The newest message that went to Telegram, when Telegram refused it or never confirmed it: the same
 * rows and outcome Messages shows. Null when the newest one arrived, or none is on record.
 */
export function lastTelegramFailure(messages: readonly SentMessage[]): SentMessage | null {
  const latest = messages.find((message) => message.channels.includes('telegram'));
  return latest?.outcome === 'failed' || latest?.outcome === 'unconfirmed' ? latest : null;
}

export const MESSAGE_LIMIT = 100;

interface Result<T> {
  data: T[] | null;
  error: { code?: string } | null;
}

/** The parts of the Supabase client this reads through. */
export interface MessageReader {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the query builder's chain is not worth restating
  from(table: string): any;
}

export type MessageRead = { status: 'ok'; messages: SentMessage[] } | { status: 'unavailable' };

const missingTable = (code: string | undefined) => code === '42P01' || code === 'PGRST205';

export async function readSentMessages(client: MessageReader, userId: string): Promise<MessageRead> {
  const events = (await client
    .from('notification_events')
    .select('id, type, title, body, trigger_reason, created_at, dedupe_key')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(MESSAGE_LIMIT)) as Result<EventRow>;
  // No table is no record, which is not a failure.
  if (events.error) return missingTable(events.error.code) ? { status: 'ok', messages: [] } : { status: 'unavailable' };
  const rows = events.data ?? [];
  if (rows.length === 0) return { status: 'ok', messages: [] };

  const ids = rows.map((row) => row.id);
  const [deliveries, opens] = (await Promise.all([
    client.from('notification_deliveries').select('event_id, channel, status, error_message, idempotency_key, created_at').eq('user_id', userId).in('event_id', ids),
    client.from('notification_engagements').select('event_id').eq('user_id', userId).in('event_id', ids),
  ])) as [Result<DeliveryRow>, Result<{ event_id: string }>];
  if (deliveries.error) return { status: 'unavailable' };
  // Opens are a nicety: without them a message is simply not marked as opened.
  return { status: 'ok', messages: toMessages(rows, deliveries.data ?? [], new Set((opens.data ?? []).map((row) => row.event_id))) };
}
