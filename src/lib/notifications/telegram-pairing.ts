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
import { proofOwner } from './chat-proof';
import { PAIRING_CODE_TTL_MINUTES, buildPairingCode, hashPairingCode } from './telegram';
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

export type PairingOutcome = 'paired' | 'invalid' | 'expired' | 'error' | 'unavailable' | 'not_private';

interface PairingRow {
  id: string;
  user_id: string;
  expires_at: string;
  used_at: string | null;
}

/** A minute of clock slack on top of the ten the code is minted with. */
const MAX_FUTURE_EXPIRY_MS = (PAIRING_CODE_TTL_MINUTES + 1) * 60_000;

type CodeLookup = { outcome: 'ok'; row: PairingRow } | { outcome: Exclude<PairingOutcome, 'paired' | 'unavailable' | 'not_private'> };

async function lookUpCode(client: SupabaseLike, code: string, now: Date): Promise<CodeLookup> {
  if (!code.trim()) return { outcome: 'invalid' };
  const { data, error: unread } = await client
    .from('channel_pairing_codes')
    .select('id, user_id, expires_at, used_at')
    .eq('code_hash', hashPairingCode(code))
    .eq('channel_type', 'telegram')
    .is('used_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (unread) return { outcome: 'error' };
  const row = data as PairingRow | null;
  if (!row) return { outcome: 'invalid' };
  const expires = new Date(row.expires_at).getTime();
  if (expires < now.getTime()) return { outcome: 'expired' };
  // The account may write its own code rows, so the stored expiry is not proof of age: a code is only
  // ever minted ten minutes ahead, and one that expires later than that has been edited.
  if (!(expires <= now.getTime() + MAX_FUTURE_EXPIRY_MS)) return { outcome: 'invalid' };
  return { outcome: 'ok', row };
}

/**
 * `/start p<code>` arrived from `chatId`: is it a live code for a private chat? Writes nothing. The
 * webhook asks the chat to confirm before it connects, because anyone can be sent a real link.
 */
export async function checkTelegramPairing(client: SupabaseLike, code: string, chatId: string, now: Date = new Date()): Promise<{ outcome: 'ready' | 'invalid' | 'expired' | 'error' | 'not_private' }> {
  const found = await lookUpCode(client, code, now);
  if (found.outcome !== 'ok') return { outcome: found.outcome };
  return { outcome: /^\d+$/.test(chatId) ? 'ready' : 'not_private' };
}

/** The confirmed code: link the chat to the code's owner as a verified channel. */
export async function completeTelegramPairing(
  client: SupabaseLike,
  code: string,
  chatId: string,
  now: Date = new Date(),
): Promise<{ outcome: PairingOutcome; userId?: string }> {
  const found = await lookUpCode(client, code, now);
  if (found.outcome !== 'ok') return { outcome: found.outcome };
  const row = found.row;

  // Only a private chat can be confirmed as one person's.
  if (!/^\d+$/.test(chatId)) return { outcome: 'not_private' };

  const stamp = now.toISOString();
  // The proof first: without it the chat would look connected and nothing would ever arrive.
  const { error: unproven } = await client.from('telegram_chat_proofs').upsert({ chat_id: chatId, user_id: row.user_id, proven_at: stamp }, { onConflict: 'chat_id' });
  if (unproven) {
    const reason = (unproven as { code?: string }).code ?? 'error';
    console.warn(JSON.stringify({ at: 'telegram.pairing', event: 'proof_not_saved', code: reason }));
    return { outcome: reason === 'PGRST205' || reason === '42P01' ? 'unavailable' : 'error' };
  }
  // The switch next, and checked: an account that said STOP has it off, and with it still off the chat
  // would be told it is connected while nothing is ever sent to it. Saved before the channel, so a
  // failure here leaves no channel that looks connected, and the same link works when tapped again.
  const { error: off } = await client.from('user_alert_preferences').upsert({ user_id: row.user_id, telegram_enabled: true, updated_at: stamp }, { onConflict: 'user_id' });
  if (off) {
    console.warn(JSON.stringify({ at: 'telegram.pairing', event: 'switch_not_saved', code: (off as { code?: string }).code ?? 'error' }));
    return { outcome: 'error' };
  }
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
  await client.from('channel_pairing_codes').update({ used_at: stamp }).eq('id', row.id);
  return { outcome: 'paired', userId: row.user_id };
}

/** The account a chat is connected to, if any: it confirmed the chat and still has it switched on. */
export async function pairedUserForChat(client: SupabaseLike, chatId: string, onUnreadable?: () => void): Promise<string | null> {
  return (await pairedAccountForChat(client, chatId, onUnreadable))?.userId ?? null;
}

/** The account a chat speaks for: the one that confirmed it, while it still has the chat switched on. */
export async function pairedAccountForChat(client: SupabaseLike, chatId: string, onUnreadable?: () => void): Promise<{ userId: string; note: string | null } | null> {
  const { userId, unreadable } = await proofOwner(client, chatId);
  // "Could not read" and "not connected" are both null; a caller that must not confuse them asks to be told.
  if (unreadable) onUnreadable?.();
  if (!userId) return null;
  const { data, error } = await client
    .from('notification_channels')
    .select('user_id')
    .eq('user_id', userId)
    .eq('channel_type', 'telegram')
    .eq('destination', chatId)
    .eq('is_active', true)
    .limit(1);
  if (error) onUnreadable?.();
  const active = Array.isArray(data) ? data.length > 0 : Boolean(data);
  return active ? { userId, note: null } : null;
}

/** STOP from a chat: retire its channels, withdraw its proof and switch the preference off. */
export async function disconnectChat(client: SupabaseLike, chatId: string, now: Date = new Date(), onFailed?: () => void): Promise<string | null> {
  const userId = await pairedUserForChat(client, chatId, onFailed);
  const stamp = now.toISOString();
  // Whether or not an account is connected, the chat's own STOP withdraws what was recorded for it.
  const { error: kept } = await client.from('telegram_chat_proofs').delete().eq('chat_id', chatId);
  // A table not yet applied holds nothing to withdraw.
  if (kept && !['PGRST205', '42P01'].includes((kept as { code?: string }).code ?? '')) onFailed?.();
  if (!userId) return null;
  const { error } = await client.from('notification_channels').update({ is_active: false, updated_at: stamp }).eq('channel_type', 'telegram').eq('destination', chatId);
  // Still connected: the caller must not say otherwise.
  if (error) {
    onFailed?.();
    return null;
  }
  const { error: unsaved } = await client.from('user_alert_preferences').upsert({ user_id: userId, telegram_enabled: false, updated_at: stamp }, { onConflict: 'user_id' });
  // Still a true disconnect: every sender needs an active channel. Logged, with no chat or account.
  if (unsaved) console.warn(JSON.stringify({ at: 'telegram.pairing', event: 'disconnect_preference_not_saved', code: (unsaved as { code?: string }).code ?? 'error' }));
  return userId;
}
