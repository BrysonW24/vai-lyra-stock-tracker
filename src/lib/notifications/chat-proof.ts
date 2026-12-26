/**
 * Which account a Telegram chat has confirmed - SERVER-ONLY, service role (migration 071). Written
 * when the bot receives the app's own connect link. A chat counts as connected, for commands and for
 * sends, only with this record; any failure to read it means "no".
 */
import type { SupabaseLike } from '@/lib/subscribe-store';

const TABLE = 'telegram_chat_proofs';

export const CONNECT_UNAVAILABLE = 'Connecting Telegram is not available yet. Nothing is sent to a Telegram chat from an account until it is.';

/** False until migration 071 is applied, or without the service key. */
export async function chatProofAvailable(client: SupabaseLike): Promise<boolean> {
  const { error } = await client.from(TABLE).select('chat_id').limit(1);
  return !error;
}

/** The chats this account confirmed, or null when that could not be read. */
export async function readProvenChatIds(client: SupabaseLike, userId: string): Promise<Set<string> | null> {
  const { data, error } = await client.from(TABLE).select('chat_id').eq('user_id', userId);
  if (error) return null;
  const rows = (Array.isArray(data) ? data : data ? [data] : []) as { chat_id?: string }[];
  return new Set(rows.map((row) => String(row.chat_id ?? '')).filter(Boolean));
}

/** The chats this account confirmed. Ones that could not be read count as none. */
export async function provenChatIds(client: SupabaseLike, userId: string): Promise<Set<string>> {
  return (await readProvenChatIds(client, userId)) ?? new Set();
}

/** The account that confirmed this chat, if any. A table not yet applied is "nobody", not a failed read. */
export async function proofOwner(client: SupabaseLike, chatId: string): Promise<{ userId: string | null; unreadable: boolean }> {
  const { data, error } = await client.from(TABLE).select('user_id').eq('chat_id', chatId).limit(1);
  if (error) return { userId: null, unreadable: !['PGRST205', '42P01'].includes((error as { code?: string }).code ?? '') };
  const row = (Array.isArray(data) ? data[0] : data) as { user_id?: string } | null | undefined;
  return { userId: row?.user_id ?? null, unreadable: false };
}

/** Telegram channel rows the account has not proven are dropped; every other channel passes. */
export async function withProvenTelegram<T extends { channel_type: string; destination?: string | null }>(
  client: SupabaseLike | null,
  userId: string,
  rows: T[],
): Promise<T[]> {
  if (!rows.some((row) => row.channel_type === 'telegram')) return rows;
  const proven = client ? await provenChatIds(client, userId) : new Set<string>();
  const kept = rows.filter((row) => row.channel_type !== 'telegram' || proven.has(String(row.destination ?? '')));
  if (kept.length < rows.length) console.warn(JSON.stringify({ at: 'notifications', event: 'telegram_not_connected', skipped: rows.length - kept.length }));
  return kept;
}
