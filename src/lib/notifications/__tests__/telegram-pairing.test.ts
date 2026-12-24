import { describe, expect, it, vi } from 'vitest';
import { fakeSupabase, type Call } from '@/lib/__tests__/fake-supabase';
import { hashPairingCode } from '../telegram';
import { PAIRING_CHANNEL_LABEL, PAIRING_TOKEN_LENGTH, checkTelegramPairing, completeTelegramPairing, disconnectChat, pairedUserForChat, startTelegramPairing } from '../telegram-pairing';

const NOW = new Date('2026-10-08T09:00:00Z');
const writes = (calls: Call[]) => calls.filter((call) => call.op !== 'select');

describe('Telegram account pairing by deep link', () => {
  it('stores only the hash of a long one-time code with a ten-minute expiry', async () => {
    const db = fakeSupabase(() => ({ data: null }));
    const started = await startTelegramPairing(db.client, 'user-1', NOW);
    if ('error' in started) throw new Error(started.error);
    expect(started.code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{20}$/);
    expect(started.code).toHaveLength(PAIRING_TOKEN_LENGTH);
    expect(started.expiresAt).toBe('2026-10-08T09:10:00.000Z');
    expect(db.calls[0]).toMatchObject({ table: 'channel_pairing_codes', op: 'insert', payload: { user_id: 'user-1', channel_type: 'telegram', code_hash: hashPairingCode(started.code), expires_at: started.expiresAt } });
    expect(JSON.stringify(db.calls[0].payload)).not.toContain(started.code);
  });

  it('completes a pairing by writing the chat as a VERIFIED channel and switching the preference on', async () => {
    const db = fakeSupabase((call) =>
      call.table === 'channel_pairing_codes' && call.op === 'select'
        ? { data: { id: 'code-1', user_id: 'user-1', expires_at: '2026-10-08T09:10:00.000Z', used_at: null } }
        : { data: null },
    );
    expect(await completeTelegramPairing(db.client, 'ABCDEFGHJKMNPQRSTUVW', '777', NOW)).toEqual({ outcome: 'paired', userId: 'user-1' });
    expect(db.calls[0].filters).toEqual([['eq', 'code_hash', hashPairingCode('ABCDEFGHJKMNPQRSTUVW')], ['eq', 'channel_type', 'telegram'], ['is', 'used_at', null]]);
    const [proof, prefs, retire, channel, used] = writes(db.calls);
    expect(proof).toMatchObject({ table: 'telegram_chat_proofs', op: 'upsert', payload: { chat_id: '777', user_id: 'user-1', proven_at: NOW.toISOString() }, options: { onConflict: 'chat_id' } });
    expect(retire).toMatchObject({ table: 'notification_channels', op: 'update', payload: { is_active: false }, filters: [['eq', 'user_id', 'user-1'], ['eq', 'channel_type', 'telegram'], ['neq', 'destination', '777']] });
    expect(channel).toMatchObject({
      table: 'notification_channels',
      op: 'upsert',
      payload: { user_id: 'user-1', channel_type: 'telegram', destination: '777', channel_label: PAIRING_CHANNEL_LABEL, is_active: true, is_verified: true, verified_at: NOW.toISOString() },
      options: { onConflict: 'user_id,channel_type,destination' },
    });
    expect(prefs).toMatchObject({ table: 'user_alert_preferences', op: 'upsert', payload: { user_id: 'user-1', telegram_enabled: true } });
    expect(used).toMatchObject({ table: 'channel_pairing_codes', op: 'update', payload: { used_at: NOW.toISOString() }, filters: [['eq', 'id', 'code-1']] });
  });

  it('refuses an expired or unknown code without writing anything', async () => {
    const expired = fakeSupabase(() => ({ data: { id: 'code-1', user_id: 'user-1', expires_at: '2026-10-08T08:59:59.000Z', used_at: null } }));
    expect(await completeTelegramPairing(expired.client, 'ABCDEFGHJKMNPQRSTUVW', '777', NOW)).toEqual({ outcome: 'expired' });
    expect(writes(expired.calls)).toEqual([]);
    const unknown = fakeSupabase(() => ({ data: null }));
    expect(await completeTelegramPairing(unknown.client, 'NOPE', '777', NOW)).toEqual({ outcome: 'invalid' });
    expect(await completeTelegramPairing(unknown.client, '', '777', NOW)).toEqual({ outcome: 'invalid' });
    expect(writes(unknown.calls)).toEqual([]);
  });

  it('refuses a code whose expiry was edited to a far-future time (the account can write its own code rows)', async () => {
    const edited = fakeSupabase(() => ({ data: { id: 'code-1', user_id: 'user-1', expires_at: '2027-10-08T09:00:00.000Z', used_at: null } }));
    expect(await completeTelegramPairing(edited.client, 'ABCDEFGHJKMNPQRSTUVW', '777', NOW)).toEqual({ outcome: 'invalid' });
    expect(await checkTelegramPairing(edited.client, 'ABCDEFGHJKMNPQRSTUVW', '777', NOW)).toEqual({ outcome: 'invalid' });
    expect(writes(edited.calls)).toEqual([]);
  });

  it('checks a live code without writing anything', async () => {
    const live = fakeSupabase(() => ({ data: { id: 'code-1', user_id: 'user-1', expires_at: '2026-10-08T09:10:00.000Z', used_at: null } }));
    expect(await checkTelegramPairing(live.client, 'ABCDEFGHJKMNPQRSTUVW', '777', NOW)).toEqual({ outcome: 'ready' });
    expect(await checkTelegramPairing(live.client, 'ABCDEFGHJKMNPQRSTUVW', '-100200', NOW)).toEqual({ outcome: 'not_private' });
    expect(writes(live.calls)).toEqual([]);
  });

  it('finds the account behind a chat and disconnects it on STOP', async () => {
    const db = fakeSupabase((call) => {
      if (call.op !== 'select') return { data: null };
      return { data: { user_id: 'user-1' } };
    });
    expect(await pairedUserForChat(db.client, '777')).toBe('user-1');
    expect(await disconnectChat(db.client, '777', NOW)).toBe('user-1');
    const [withdraw, retire, prefs] = writes(db.calls);
    expect(withdraw).toMatchObject({ table: 'telegram_chat_proofs', op: 'delete', filters: [['eq', 'chat_id', '777']] });
    expect(retire).toMatchObject({ table: 'notification_channels', payload: { is_active: false }, filters: [['eq', 'channel_type', 'telegram'], ['eq', 'destination', '777']] });
    expect(prefs).toMatchObject({ table: 'user_alert_preferences', payload: { user_id: 'user-1', telegram_enabled: false } });
    const stranger = fakeSupabase(() => ({ data: null }));
    expect(await disconnectChat(stranger.client, '888', NOW)).toBeNull();
    expect(writes(stranger.calls).map((call) => [call.table, call.op])).toEqual([['telegram_chat_proofs', 'delete']]);
  });

  it('connects a chat only through its confirmation, then only the confirming account', async () => {
    const unconfirmed = fakeSupabase((call) => (call.table === 'notification_channels' ? { data: { user_id: 'user-2' } } : { data: null }));
    expect(await pairedUserForChat(unconfirmed.client, '777')).toBeNull();

    const confirmed = fakeSupabase((call) => (call.table === 'telegram_chat_proofs' ? { data: { user_id: 'owner' } } : { data: null }));
    expect(await pairedUserForChat(confirmed.client, '777')).toBeNull();
    expect(confirmed.calls[1]).toMatchObject({ table: 'notification_channels', filters: expect.arrayContaining([['eq', 'user_id', 'owner'], ['eq', 'destination', '777']]) });
  });

  it('does not connect a group, or anything while the proof cannot be saved', async () => {
    const code = { data: { id: 'code-1', user_id: 'user-1', expires_at: '2026-10-08T09:10:00.000Z', used_at: null } };
    const group = fakeSupabase((call) => (call.table === 'channel_pairing_codes' && call.op === 'select' ? code : { data: null }));
    expect((await completeTelegramPairing(group.client, 'ABCDEFGHJKMNPQRSTUVW', '-100123', NOW)).outcome).toBe('not_private');
    expect(writes(group.calls)).toEqual([]);
    const unapplied = fakeSupabase((call) => {
      if (call.table === 'telegram_chat_proofs') return { data: null, error: { code: 'PGRST205', message: 'no such table' } };
      return call.table === 'channel_pairing_codes' && call.op === 'select' ? code : { data: null };
    });
    expect((await completeTelegramPairing(unapplied.client, 'ABCDEFGHJKMNPQRSTUVW', '777', NOW)).outcome).toBe('unavailable');
    expect(writes(unapplied.calls).map((call) => call.table)).toEqual(['telegram_chat_proofs']);
  });

  it('does not say connected when the Telegram switch could not be saved, and the same link still works', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // The answers as Production gives them: a stored code row, a write that worked (no rows back), and
    // a write the database timed out on.
    const code = { data: { id: '6f1c2f0e-8f0a-4a57-9d0c-2f6a4b1e7c11', user_id: '0b9a3c52-1d7e-4f6b-8a2c-5e4d3f2a1b00', expires_at: '2026-10-08T09:10:00.482913+00:00', used_at: null }, error: null, count: null, status: 200, statusText: 'OK' };
    const saved = { data: null, error: null, count: null, status: 201, statusText: 'Created' };
    const timedOut = { data: null, error: { code: '57014', details: null, hint: null, message: 'canceling statement due to statement timeout' }, count: null, status: 500, statusText: 'Internal Server Error' };
    let failing = true;
    const db = fakeSupabase((call) => {
      if (call.table === 'channel_pairing_codes' && call.op === 'select') return code;
      return call.table === 'user_alert_preferences' && failing ? timedOut : saved;
    });
    expect(await completeTelegramPairing(db.client, 'ABCDEFGHJKMNPQRSTUVW', '777', NOW)).toEqual({ outcome: 'error' });
    // Nothing that makes the chat look connected, and the code is not spent.
    expect(writes(db.calls).map((call) => call.table)).toEqual(['telegram_chat_proofs', 'user_alert_preferences']);
    expect(warn).toHaveBeenCalledWith(JSON.stringify({ at: 'telegram.pairing', event: 'switch_not_saved', code: '57014' }));
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/0b9a3c52|777/);
    failing = false;
    expect(await completeTelegramPairing(db.client, 'ABCDEFGHJKMNPQRSTUVW', '777', NOW)).toEqual({ outcome: 'paired', userId: '0b9a3c52-1d7e-4f6b-8a2c-5e4d3f2a1b00' });
    expect(writes(db.calls).slice(2).map((call) => `${call.table}.${call.op}`)).toEqual([
      'telegram_chat_proofs.upsert',
      'user_alert_preferences.upsert',
      'notification_channels.update',
      'notification_channels.upsert',
      'channel_pairing_codes.update',
    ]);
    warn.mockRestore();
  });

  it('still disconnects when the preference cannot be saved, and logs it without saying who', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = fakeSupabase((call) => {
      if (call.table === 'user_alert_preferences') return { data: null, error: { code: '57014', message: 'timeout for user-1 777' } };
      return call.op === 'select' ? { data: { user_id: 'user-1' } } : { data: null };
    });
    const failed = vi.fn();
    expect(await disconnectChat(db.client, '777', NOW, failed)).toBe('user-1');
    expect(failed).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]).toEqual([JSON.stringify({ at: 'telegram.pairing', event: 'disconnect_preference_not_saved', code: '57014' })]);
    warn.mockRestore();
  });
});
