/**
 * Row 313: opening a Telegram connect link connects nothing. Anyone can be sent a real link, so the
 * chat is asked first, and only its own tap on the button connects it. Nothing here reaches Telegram
 * or a database: both are stubbed.
 */
import { NextRequest } from 'next/server';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase, type Answer, type Call } from '@/lib/__tests__/fake-supabase';

const CODE = 'ABCDEFGHJKMNPQRSTUVW';
const hoisted = vi.hoisted(() => ({ calls: [] as unknown[], sent: [] as { text: string; options: unknown }[] }));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServiceClient: () => {
    const db = fakeSupabase((call): Answer => {
      hoisted.calls.push(call);
      return call.table === 'channel_pairing_codes' && call.op === 'select'
        ? { data: { id: 'code-1', user_id: 'user-1', expires_at: new Date(Date.now() + 5 * 60_000).toISOString(), used_at: null } }
        : { data: null };
    });
    return db.client;
  },
  getSessionUser: async () => null,
}));
vi.mock('@/lib/people/link', () => ({ linkIdentity: async () => undefined, unlinkChat: async () => undefined }));
vi.mock('@/lib/notifications/telegram', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notifications/telegram')>()),
  sendTelegramMessage: async (_chat: string, text: string, _key: string, options?: unknown) => {
    hoisted.sent.push({ text, options });
    return { status: 'sent' };
  },
  answerCallbackQuery: async () => ({ ok: true }),
}));

import { POST } from '../route';

let id = 9000;
const post = (body: object) =>
  POST(
    new NextRequest('https://lyra.example/api/webhooks/telegram', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'test-webhook-secret' },
      body: JSON.stringify({ update_id: (id += 1), ...body }),
    }),
  );
const writes = () => (hoisted.calls as Call[]).filter((c) => c.op !== 'select');

describe('connecting a chat to an account takes a tap in that chat', () => {
  beforeEach(() => {
    process.env.TELEGRAM_WEBHOOK_SECRET = 'test-webhook-secret';
    hoisted.calls = [];
    hoisted.sent = [];
  });
  afterEach(() => {
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
  });

  it('opening the link asks, with a button, and writes nothing', async () => {
    const chat = (id += 1);
    await post({ message: { message_id: 1, text: `/start p${CODE}`, chat: { id: chat, type: 'private' }, from: { id: chat } } });
    const reply = hoisted.sent.at(-1)!;
    expect(reply.text).toMatch(/Connect this chat to a Lyra account\?/);
    expect(reply.text).toMatch(/someone else sent you this link/);
    expect(JSON.stringify(reply.options)).toContain(`pc:${CODE}`);
    expect(writes()).toEqual([]);
  });

  it('the chat\'s own tap connects it', async () => {
    const chat = (id += 1);
    await post({ callback_query: { id: 'q1', from: { id: chat }, data: `pc:${CODE}`, message: { message_id: 2, chat: { id: chat, type: 'private' } } } });
    const told = hoisted.sent.at(-1)!;
    expect(told.text).toMatch(/^<b>Telegram is connected ✅<\/b>\n/);
    // The safety line is still sent, now as the last words before the research line.
    expect(told.text).toMatch(/\nIf you did not just tap Connect Telegram in your own Lyra account, reply STOP now\.\n<i>Research, not advice\.<\/i>$/);
    expect(told.options).toMatchObject({ parseMode: 'HTML', replyMarkup: { inline_keyboard: [[{ text: 'Choose your alerts', url: 'https://lyra.example/account/notifications' }]] } });
    expect(writes().some((c) => c.table === 'notification_channels' && c.op === 'upsert')).toBe(true);
  });

  it('a tap that is not from the chat itself (a group, or someone else) connects nothing', async () => {
    await post({ callback_query: { id: 'q2', from: { id: 111 }, data: `pc:${CODE}`, message: { message_id: 3, chat: { id: -222, type: 'group' } } } });
    expect(writes()).toEqual([]);
    expect(hoisted.sent).toEqual([]);
  });
});
