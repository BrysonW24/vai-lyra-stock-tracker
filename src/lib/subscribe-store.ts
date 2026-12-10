/**
 * The subscribe-by-link store - SERVER-ONLY, always through the service-role client.
 *
 * `briefing_subscribers` (migration 059) has RLS on and no policies: nobody but the API routes,
 * the Telegram webhook and the worker ever reads it, and each of them scopes every query to one
 * row by id, token or chat id. The functions take the client as a parameter so the unit tests can
 * hand in a small fake (the same convention as notifications/dispatch.ts).
 *
 * State machine per row: pending -> active (the /start webhook learns the chat id, or the email
 * confirmation link is opened) -> unsubscribed (STOP, the link, a blocked bot, or 'replaced' when
 * the same chat / inbox subscribes again). A row is kept as the audit trail; it is deleted when the
 * account is erased, or by /forget in the chat once it has ended.
 */
import { record } from '@/lib/messaging/ledger';
import type { SubscribeChannel, SubscribeTopic } from './subscribe';

export type SupabaseLike = {
  // Only `.from()` is required of the injected client; the builder chain stays `any` on purpose so
  // unit tests can hand in a tiny fake without recreating supabase-js generics.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
};

export type SubscriberStatus = 'pending' | 'active' | 'unsubscribed';

export interface SubscriberRow {
  id: string;
  token: string;
  channel: SubscribeChannel;
  email: string | null;
  telegram_chat_id: string | null;
  topics: string[];
  holdings: string[];
  status: SubscriberStatus;
  created_at?: string | null;
}

const TABLE = 'briefing_subscribers';
export const SUBSCRIBER_COLUMNS = 'id, token, channel, email, telegram_chat_id, topics, holdings, status, created_at';

interface DbError {
  code?: string;
  message?: string;
}

/** PostgREST answers PGRST205 (not in the schema cache) or Postgres 42P01 when migration 059 has not been applied yet. */
export function isMissingTable(error: DbError | null | undefined): boolean {
  if (!error) return false;
  return error.code === 'PGRST205' || error.code === '42P01' || /does not exist|schema cache/i.test(error.message || '');
}

export interface NewSubscriber {
  token: string;
  channel: SubscribeChannel;
  email?: string | null;
  topics: SubscribeTopic[];
  holdings: string[];
  userId?: string | null;
  source?: string | null;
}

export type StoreFailure = { error: 'table_missing' | 'db'; message: string };

export async function createSubscriber(client: SupabaseLike, input: NewSubscriber): Promise<{ row: SubscriberRow } | StoreFailure> {
  const { data, error } = await client
    .from(TABLE)
    .insert({
      token: input.token,
      channel: input.channel,
      email: input.channel === 'email' ? (input.email || '').trim().toLowerCase() || null : null,
      topics: input.topics,
      holdings: input.holdings,
      status: 'pending',
      user_id: input.userId || null,
      source: input.source?.slice(0, 120) || null,
    })
    .select(SUBSCRIBER_COLUMNS)
    .single();
  if (error || !data) {
    const failure: DbError = error || {};
    return { error: isMissingTable(failure) ? 'table_missing' : 'db', message: failure.message || 'insert failed' };
  }
  return { row: data as SubscriberRow };
}

export async function findByToken(client: SupabaseLike, token: string, onUnreadable?: () => void): Promise<SubscriberRow | null> {
  if (!token) return null;
  const { data, error } = await client.from(TABLE).select(SUBSCRIBER_COLUMNS).eq('token', token).maybeSingle();
  if (error) onUnreadable?.();
  return (data as SubscriberRow | null) || null;
}

export async function findById(client: SupabaseLike, id: string, onUnreadable?: () => void): Promise<SubscriberRow | null> {
  if (!id) return null;
  const { data, error } = await client.from(TABLE).select(SUBSCRIBER_COLUMNS).eq('id', id).maybeSingle();
  if (error) onUnreadable?.();
  return (data as SubscriberRow | null) || null;
}

export type ActivationOutcome = 'activated' | 'already' | 'unknown' | 'error';

/** One live subscription per chat / inbox: any other active row for the same destination is superseded first. */
async function supersede(client: SupabaseLike, column: 'telegram_chat_id' | 'email', destination: string, keepId: string, now: string): Promise<void> {
  await client
    .from(TABLE)
    .update({ status: 'unsubscribed', unsubscribe_reason: 'replaced', unsubscribed_at: now, updated_at: now })
    .eq(column, destination)
    .eq('status', 'active')
    .neq('id', keepId);
}

/**
 * The bot received `/start s<token>` from `chatId`: that chat now owns the subscription. Telegram
 * delivering the update IS the proof of ownership - the chat id is never typed by anyone.
 */
export async function activateTelegramSubscriber(client: SupabaseLike, token: string, chatId: string, now: Date = new Date()): Promise<ActivationOutcome> {
  let unreadable = false;
  const row = await findByToken(client, token, () => (unreadable = true));
  // A link that could not be read is not a link that is not recognised.
  if (unreadable) return 'error';
  if (!row || row.channel !== 'telegram') return 'unknown';
  if (row.status === 'active' && row.telegram_chat_id === chatId) return 'already';
  const stamp = now.toISOString();
  await supersede(client, 'telegram_chat_id', chatId, row.id, stamp);
  const { error } = await client
    .from(TABLE)
    .update({ telegram_chat_id: chatId, status: 'active', confirmed_at: stamp, unsubscribed_at: null, unsubscribe_reason: null, updated_at: stamp })
    .eq('id', row.id);
  return error ? 'error' : 'activated';
}

/** The confirmation link was opened: the inbox is proven. */
export async function confirmEmailSubscriber(client: SupabaseLike, id: string, now: Date = new Date()): Promise<ActivationOutcome> {
  const row = await findById(client, id);
  if (!row || row.channel !== 'email' || !row.email) return 'unknown';
  if (row.status === 'active') return 'already';
  const stamp = now.toISOString();
  await supersede(client, 'email', row.email, row.id, stamp);
  const { error } = await client
    .from(TABLE)
    .update({ status: 'active', confirmed_at: stamp, unsubscribed_at: null, unsubscribe_reason: null, updated_at: stamp })
    .eq('id', row.id);
  return error ? 'error' : 'activated';
}

export type UnsubscribeOutcome = 'done' | 'unknown' | 'error';

export async function unsubscribeById(client: SupabaseLike, id: string, reason: string, now: Date = new Date()): Promise<UnsubscribeOutcome> {
  let unreadable = false;
  const row = await findById(client, id, () => (unreadable = true));
  // A row that could not be read is not "no such subscription": the mail client should try again.
  if (unreadable) return 'error';
  if (!row) return 'unknown';
  if (row.status === 'unsubscribed') return 'done';
  const stamp = now.toISOString();
  const { error } = await client
    .from(TABLE)
    .update({ status: 'unsubscribed', unsubscribe_reason: reason, unsubscribed_at: stamp, updated_at: stamp })
    .eq('id', row.id);
  if (!error) await record({ type: 'briefing', channel: 'email', metric: 'stopped' });
  return error ? 'error' : 'done';
}

/** STOP from a chat ends every live subscription that chat holds. Returns how many it ended. */
export async function unsubscribeChat(client: SupabaseLike, chatId: string, reason: string, now: Date = new Date(), onUnreadable?: () => void): Promise<number> {
  const stamp = now.toISOString();
  const { data, error } = await client
    .from(TABLE)
    .update({ status: 'unsubscribed', unsubscribe_reason: reason, unsubscribed_at: stamp, updated_at: stamp })
    .eq('telegram_chat_id', chatId)
    .eq('status', 'active')
    .select('id');
  if (error) onUnreadable?.();
  return Array.isArray(data) ? data.length : 0;
}

export async function activeChatSubscription(client: SupabaseLike, chatId: string, onUnreadable?: () => void): Promise<SubscriberRow | null> {
  const { data, error } = await client.from(TABLE).select(SUBSCRIBER_COLUMNS).eq('telegram_chat_id', chatId).eq('status', 'active').limit(1).maybeSingle();
  if (error) onUnreadable?.();
  return (data as SubscriberRow | null) || null;
}

/**
 * /forget: this chat's own ended sign-ups go, with the reactions kept against them. `chatId` is the
 * chat the bot received the command from, never a typed value. Returns what to tell that chat, or
 * null when there is nothing to say.
 */
export async function forgetEndedSignups(client: SupabaseLike, chatId: string): Promise<string | null> {
  const FAILED = "Lyra couldn't delete your ended briefing sign-up just now - send /forget again in a minute.";
  const { data, error } = await client.from(TABLE).select('id, status').eq('telegram_chat_id', chatId);
  if (error) return isMissingTable(error) ? null : FAILED;
  const rows = (data ?? []) as Array<{ id: string; status: SubscriberStatus }>;
  const ids = rows.filter((row) => row.status === 'unsubscribed').map((row) => row.id);
  const live = rows.some((row) => row.status === 'active') ? 'Your briefing sign-up is still on: send STOP first, then /forget deletes it.' : null;
  if (ids.length === 0) return live;
  // The reactions first: once the row has gone nothing says they were this chat's.
  const reactions = await client.from('content_feedback').delete().in('subscriber_id', ids);
  if (reactions.error && !isMissingTable(reactions.error)) return FAILED;
  const gone = await client.from(TABLE).delete().in('id', ids).eq('status', 'unsubscribed');
  if (gone.error) {
    // The ratings and written replies (one row each) have already gone by now (unless there is no table for them), so the reply says so.
    return reactions.error ? FAILED : 'Any ratings and written replies on your ended briefing sign-up are deleted, but the sign-up itself is not - send /forget again in a minute.';
  }
  return ['Your ended briefing sign-up for this chat is deleted, with any ratings and written replies on it.', live].filter(Boolean).join(' ');
}
