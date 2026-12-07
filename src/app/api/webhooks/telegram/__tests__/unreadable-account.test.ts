/**
 * A database read that fails is not "this chat is not connected": no typed command may then ask a
 * connected reader to connect again, or answer as though they had nothing saved.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase, type Answer, type Call } from '@/lib/__tests__/fake-supabase';

const hoisted = vi.hoisted(() => ({ answer: (_call: unknown) => ({ data: null }) as unknown, sent: [] as string[] }));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServiceClient: () => fakeSupabase((call) => hoisted.answer(call) as Answer).client,
  getSessionUser: async () => null,
}));
vi.mock('@/lib/notifications/telegram', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notifications/telegram')>()),
  sendTelegramMessage: async (_chat: string, text: string) => {
    hoisted.sent.push(text);
    return { status: 'sent' };
  },
}));

import { POST } from '../route';

const UNREAD = 'Your account could not be read right now - try again in a minute.';
let id = 5000;

async function say(text: string): Promise<string> {
  id += 1;
  await POST(
    new NextRequest('https://lyra.example/api/webhooks/telegram', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'test-webhook-secret' },
      body: JSON.stringify({ update_id: id, message: { message_id: id, text, chat: { id, type: 'private' }, from: { id } } }),
    }),
  );
  return hoisted.sent.at(-1)!;
}

const failed = { data: null, error: { message: 'timeout' } };
const connected = (failing: string) => (call: unknown) => {
  const table = (call as Call).table;
  if (table === failing) return failed;
  return table === 'notification_channels' || table === 'telegram_chat_proofs' ? { data: { user_id: 'u1' } } : { data: null };
};

describe('typed commands when a read fails', () => {
  beforeEach(() => {
    process.env.TELEGRAM_WEBHOOK_SECRET = 'test-webhook-secret';
    hoisted.sent = [];
  });
  afterEach(() => {
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
  });

  it.each(['/why', '/level', '/level NVDA 120', '/goal', '/week', '/when', '/muted', '/unmute NVDA', '/portfolio', '/watchlist', '/today', '/paper'])(
    '%s says the account could not be read, and never to connect',
    async (command) => {
      hoisted.answer = connected('notification_channels');
      const reply = await say(command);
      expect(reply).toBe(UNREAD);
      expect(reply).not.toMatch(/not linked|connect telegram|needs a connected/i);
    },
  );

  it('a connect link that cannot be checked is not called unrecognised', async () => {
    hoisted.answer = (call) => ((call as Call).table === 'channel_pairing_codes' ? failed : { data: null });
    expect(await say('/start pabc123')).toBe('Something went wrong connecting this chat - tap the link again in a minute.');
  });

  it('/status says so in place of the connection line', async () => {
    hoisted.answer = connected('notification_channels');
    const reply = await say('/status');
    expect(reply).toContain(UNREAD);
    expect(reply).not.toMatch(/not linked|connect telegram/i);
    hoisted.answer = connected('briefing_subscribers');
    expect(await say('/status')).toContain('Evening briefing: could not be read right now');
  });

  it.each(['notification_channels', 'briefing_subscribers', 'telegram_chat_proofs'])('/stop does not claim there was nothing to end when %s cannot be read', async (table) => {
    hoisted.answer = (call) => {
      const asked = (call as Call).table;
      if (asked === table) return failed;
      return table === 'notification_channels' && asked === 'telegram_chat_proofs' ? { data: { user_id: 'u1' } } : { data: null };
    };
    const reply = await say('/stop');
    expect(reply).toContain('Send STOP again in a minute.');
    expect(reply).not.toContain('nothing was changed');
  });

  it.each(['STOP', '/stop', '/unsubscribe', 'unsubscribe'])('%s never says it disconnected when the disconnect could not be saved', async (typed) => {
    hoisted.answer = (call) => {
      const { table, op } = call as Call;
      if (table === 'telegram_chat_proofs') return { data: { user_id: 'u1' } };
      if (table === 'notification_channels') return op === 'update' ? failed : { data: { user_id: 'u1' } };
      return { data: null };
    };
    const reply = await say(typed);
    expect(reply).toContain('Your STOP did not go through completely');
    expect(reply).toContain('Send STOP again in a minute.');
    expect(reply).not.toMatch(/no longer connected|will not message|nothing was changed|has ended/i);
  });

  it.each(['STOP', '/unsubscribe'])('%s never says the briefing ended when that could not be saved', async (typed) => {
    hoisted.answer = (call) => ((call as Call).table === 'briefing_subscribers' && (call as Call).op === 'update' ? failed : { data: null });
    const reply = await say(typed);
    expect(reply).toContain('Send STOP again in a minute.');
    expect(reply).not.toMatch(/has ended|no longer connected|nothing was changed/i);
  });

  it.each([
    ['/why', 'user_alert_preferences', 'Your settings could not be read'],
    ['/when', 'user_alert_preferences', 'Your quiet hours could not be read'],
    ['/level', 'watchlist_items', UNREAD],
    ['/goal', 'operator_profiles', UNREAD],
    ['/week', 'notification_events', UNREAD],
    ['/muted', 'user_alert_preferences', 'Your muted names could not be read'],
    ['/unmute NVDA', 'user_alert_preferences', 'could not be saved'],
  ])('%s does not report a failed read of %s as nothing saved', async (command, table, expected) => {
    hoisted.answer = connected(table);
    expect(await say(command)).toContain(expected);
  });
});
