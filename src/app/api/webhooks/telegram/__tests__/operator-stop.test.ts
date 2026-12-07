/** STOP does not turn off what the server sends the operator's own chats, so the reply there says so. */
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

const KEYS = ['TELEGRAM_CHAT_ID', 'OPS_TELEGRAM_CHAT_ID', 'SUMMARY_TELEGRAM_CHAT_ID', 'TELEGRAM_PAPER_CHAT_ID', 'TELEGRAM_UPDATES_CHAT_ID'];
const STILL = /STOP does not turn off .*Job failure alerts, scanner alerts/;
const PROMISE = /will not message this chat/;
let id = 9000;

async function stop(): Promise<string> {
  id += 1;
  await POST(
    new NextRequest('https://lyra.example/api/webhooks/telegram', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'test-webhook-secret' },
      body: JSON.stringify({ update_id: id, message: { message_id: id, text: 'STOP', chat: { id, type: 'private' }, from: { id } } }),
    }),
  );
  return hoisted.sent.at(-1)!;
}

const paired = (call: unknown) => (['notification_channels', 'telegram_chat_proofs'].includes((call as Call).table) ? { data: { user_id: 'u1' } } : { data: null });

describe('STOP from an operator chat', () => {
  beforeEach(() => {
    process.env.TELEGRAM_WEBHOOK_SECRET = 'test-webhook-secret';
    hoisted.sent = [];
    hoisted.answer = paired;
  });
  afterEach(() => {
    for (const key of ['TELEGRAM_WEBHOOK_SECRET', ...KEYS]) delete process.env[key];
  });

  it.each(KEYS)('%s: disconnects, says what still arrives and promises no silence', async (key) => {
    process.env[key] = String(id + 1);
    const reply = await stop();
    expect(reply).toContain('This chat is no longer connected to your Lyra account.');
    expect(reply).toMatch(STILL);
    expect(reply).not.toMatch(PROMISE);
  });

  it('says it when there was nothing to end', async () => {
    process.env.TELEGRAM_CHAT_ID = String(id + 1);
    hoisted.answer = () => ({ data: null });
    expect(await stop()).toMatch(STILL);
  });

  it('says it when STOP did not go through', async () => {
    process.env.TELEGRAM_CHAT_ID = String(id + 1);
    hoisted.answer = () => ({ data: null, error: { message: 'timeout' } });
    const reply = await stop();
    expect(reply).toContain('did not go through completely');
    expect(reply).toMatch(STILL);
  });

  it('leaves every other chat with the reply it had', async () => {
    process.env.TELEGRAM_CHAT_ID = '1';
    const reply = await stop();
    expect(reply).toMatch(PROMISE);
    expect(reply).not.toMatch(STILL);
  });
});
