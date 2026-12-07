import { createSupabaseAdminClient } from '@/lib/supabase/admin';

/**
 * Joining one person's records (board row 101, migration 069). Call these only with proof: a chat id
 * the bot received itself, a pairing code, a confirmed sign-in address. A typed value is not proof.
 *
 * Linking is OFF unless ENABLE_PEOPLE_LINKING is true. Forgetting is not switched: it only deletes.
 * Neither ever throws or blocks a reply for long: with no database, or the migration not applied,
 * nothing happens.
 */
type Rpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data?: unknown; error: { code?: string } | null }> };

const TIMEOUT_MS = 3000;
// PostgREST and Postgres for "no such function": the migration has not been applied.
const NOT_APPLIED = new Set(['PGRST202', '42883']);

async function call(fn: string, args: Record<string, unknown>, client: Rpc | null, onFailed?: () => void): Promise<unknown> {
  if (!client) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { data, error } = await Promise.race([
      Promise.resolve(client.rpc(fn, args)),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS); }),
    ]);
    if (error && !NOT_APPLIED.has(error.code ?? '')) {
      console.warn(JSON.stringify({ at: 'people', fn, code: error.code ?? 'error' }));
      onFailed?.();
    }
    return error ? null : data;
  } catch {
    console.warn(JSON.stringify({ at: 'people', fn, code: 'unreachable' }));
    onFailed?.();
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const admin = () => createSupabaseAdminClient() as unknown as Rpc | null;

/** `userId` only when the same act proves both the account and this identity. */
export async function linkIdentity(kind: 'telegram' | 'email', value: string, userId: string | null = null, client?: Rpc | null): Promise<void> {
  if (process.env.ENABLE_PEOPLE_LINKING !== 'true') return;
  if (client === undefined) client = admin();
  await call('link_identity', { p_kind: kind, p_value: kind === 'email' ? value.toLowerCase() : value, p_user: userId }, client);
}

/** /leave and /kick: drops the chat's person when nothing else is attached to them. */
export async function forgetChatPerson(chatId: string, client: Rpc | null = admin()): Promise<void> {
  await call('forget_chat_person', { p_chat: chatId }, client);
}

/**
 * STOP: takes the chat off an account's record (078). True only when there was a link to remove.
 * `onFailed` hears of a real failure, never of a database that has no such function yet.
 */
export async function unlinkChat(chatId: string, client: Rpc | null = admin(), onFailed?: () => void): Promise<boolean> {
  return (await call('unlink_chat', { p_chat: chatId }, client, onFailed)) === true;
}
