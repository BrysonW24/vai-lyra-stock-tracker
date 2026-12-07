/**
 * Telegram pairing for ACCOUNTS - SERVER-ONLY: "Connect Telegram" in Settings > Notifications.
 *
 * Replaces the chat-id dance (find @userinfobot, copy a number, paste it, save, send /start, save
 * again) that not one of the four production accounts completed. The app mints a one-time code,
 * stores only its hash in channel_pairing_codes (migration 020, 10-minute expiry), and hands the
 * browser a `t.me/<bot>?start=p<code>` link. Tapping it makes Telegram send `/start p<code>` from
 * the person's own chat; the webhook hashes the code, matches the unused unexpired row, and writes
 * the chat id into notification_channels as a VERIFIED channel - verified because the update came
 * from that chat, which is stronger proof than a probe message landing.
 *
 * Functions take the client as a parameter (service role in production) so the unit tests use a
 * small fake, the same convention as subscribe-store.ts and notifications/dispatch.ts.
 */
import { buildPairingCode, hashPairingCode } from './telegram';
import type { SupabaseLike } from '@/lib/subscribe-store';

/** Long enough that the link, not the clock, is the security: 31^20 possibilities, never typed. */
export const PAIRING_TOKEN_LENGTH = 20;
export const PAIRING_CHANNEL_LABEL = 'Telegram (connected from the app)';

export interface PairingStart {
  /** Plaintext code for the deep link - shown to the owner once, never stored. */
  code: string;
  expiresAt: string;
}

export async function startTelegramPairing(client: SupabaseLike, userId: string, now: Date = new Date()): Promise<PairingStart | { error: string }> {
  const pairing = buildPairingCode(now, PAIRING_TOKEN_LENGTH);
  const { error } = await client
    .from('channel_pairing_codes')
    .insert({ user_id: userId, channel_type: 'telegram', code_hash: pairing.codeHash, expires_at: pairing.expiresAt });
  if (error) return { error: (error as { message?: string }).message || 'could not store the pairing code' };
  return { code: pairing.code, expiresAt: pairing.expiresAt };
}

export type PairingOutcome = 'paired' | 'invalid' | 'expired' | 'error';

interface PairingRow {
  id: string;
  user_id: string;
  expires_at: string;
  used_at: string | null;
}

/** `/start p<code>` arrived from `chatId`: link the chat to the code's owner as a verified channel. */
export async function completeTelegramPairing(
  client: SupabaseLike,
  code: string,
  chatId: string,
  now: Date = new Date(),
): Promise<{ outcome: PairingOutcome; userId?: string }> {
  if (!code.trim()) return { outcome: 'invalid' };
  const { data } = await client
    .from('channel_pairing_codes')
    .select('id, user_id, expires_at, used_at')
    .eq('code_hash', hashPairingCode(code))
    .eq('channel_type', 'telegram')
    .is('used_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = data as PairingRow | null;
  if (!row) return { outcome: 'invalid' };
  if (new Date(row.expires_at).getTime() < now.getTime()) return { outcome: 'expired' };

  const stamp = now.toISOString();
  // One active Telegram channel per account: whatever was saved by hand before is retired.
  await client.from('notification_channels').update({ is_active: false, updated_at: stamp }).eq('user_id', row.user_id).eq('channel_type', 'telegram').neq('destination', chatId);
  const { error } = await client.from('notification_channels').upsert(
    {
      user_id: row.user_id,
      channel_type: 'telegram',
      destination: chatId,
      channel_label: PAIRING_CHANNEL_LABEL,
      is_active: true,
      is_verified: true,
      verified_at: stamp,
      updated_at: stamp,
    },
    { onConflict: 'user_id,channel_type,destination' },
  );
  if (error) return { outcome: 'error' };
  await recordChatProof(client, row.user_id, chatId, stamp);
  await client.from('user_alert_preferences').upsert({ user_id: row.user_id, telegram_enabled: true, updated_at: stamp }, { onConflict: 'user_id' });
  await client.from('channel_pairing_codes').update({ used_at: stamp }).eq('id', row.id);
  return { outcome: 'paired', userId: row.user_id };
}

/**
 * The server's own record that this private chat opened this account's connect link (migration 071;
 * the account cannot write it). A group is never recorded. A failure leaves the pairing as it is.
 */
async function recordChatProof(client: SupabaseLike, userId: string, chatId: string, stamp: string): Promise<void> {
  if (!/^\d+$/.test(chatId)) return;
  const { error } = await client.from('telegram_chat_proofs').upsert({ chat_id: chatId, user_id: userId, proven_at: stamp }, { onConflict: 'chat_id' });
  const code = (error as { code?: string } | null)?.code;
  if (error && code !== 'PGRST205' && code !== '42P01') console.warn(JSON.stringify({ at: 'telegram.pairing', event: 'proof_not_saved', code: code ?? 'error' }));
}

/** The account a chat is connected to, if any (an active Telegram channel row with that chat id). */
export async function pairedUserForChat(client: SupabaseLike, chatId: string): Promise<string | null> {
  return (await pairedAccountForChat(client, chatId))?.userId ?? null;
}

/** The account a chat speaks for: when two are connected to it, the one connected most recently. */
export async function pairedAccountForChat(client: SupabaseLike, chatId: string): Promise<{ userId: string; note: string | null } | null> {
  const { data } = await client
    .from('notification_channels')
    .select('user_id, updated_at')
    .eq('channel_type', 'telegram')
    .eq('destination', chatId)
    .eq('is_active', true)
    .order('updated_at', { ascending: false })
    .limit(2);
  const rows = (Array.isArray(data) ? data : data ? [data] : []) as { user_id?: string; updated_at?: string }[];
  const userId = rows[0]?.user_id;
  if (!userId) return null;
  const shared = rows.some((row) => row.user_id && row.user_id !== userId);
  const since = rows[0]?.updated_at?.slice(0, 10);
  return { userId, note: shared ? `This chat is connected to more than one Lyra account. This is the one connected most recently${since ? `, on ${since}` : ''}.` : null };
}

/** STOP from a paired chat: retire the channel and switch the preference off, so nothing else is sent there. */
export async function disconnectChat(client: SupabaseLike, chatId: string, now: Date = new Date()): Promise<string | null> {
  // The chat's own STOP also withdraws its record, whether or not an account is connected.
  await client.from('telegram_chat_proofs').delete().eq('chat_id', chatId);
  const userId = await pairedUserForChat(client, chatId);
  if (!userId) return null;
  const stamp = now.toISOString();
  await client.from('notification_channels').update({ is_active: false, updated_at: stamp }).eq('channel_type', 'telegram').eq('destination', chatId);
  await client.from('user_alert_preferences').upsert({ user_id: userId, telegram_enabled: false, updated_at: stamp }, { onConflict: 'user_id' });
  return userId;
}
