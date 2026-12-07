/**
 * Each web path that sends or ends messages, run for real with the shared store faked: what lands in
 * the ledger is read from the commands it was sent.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase, type Answer, type Call } from '@/lib/__tests__/fake-supabase';
import { baseTables, fakeSupabase as notificationDb } from '@/lib/notifications/__tests__/fake-supabase';

const hoisted = vi.hoisted(() => ({
  commands: [] as unknown[][],
  answer: (_call: unknown) => ({ data: null }) as unknown,
}));

vi.mock('@/lib/circle/store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/circle/store')>()),
  upstashRedis: async (command: unknown[]) => {
    hoisted.commands.push(command);
    return 1;
  },
}));

vi.mock('@/lib/supabase/server', () => {
  const client = () => ({
    ...fakeSupabase((call) => hoisted.answer(call) as Answer).client,
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
  });
  return { createSupabaseServiceClient: client, createSupabaseServerClient: async () => client(), getSessionUser: async () => ({ id: 'u1' }) };
});

vi.mock('@/lib/notifications/telegram', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notifications/telegram')>()),
  sendTelegramMessage: async () => ({ status: 'sent' }),
  answerCallbackQuery: async () => ({ ok: true }),
  editMessageReplyMarkup: async () => ({ ok: true }),
}));

import { POST as pushOff } from '@/app/api/push/unsubscribe/route';
import { POST as webhook } from '@/app/api/webhooks/telegram/route';
import { dispatchNotificationEvent } from '@/lib/notifications/dispatch';
import { unsubscribeById } from '@/lib/subscribe-store';

/** The ledger fields counted, without the size and writer that follow them. */
const counted = () => hoisted.commands.filter((command) => command[0] === 'HINCRBY').map((command) => String(command[2]).split('|').slice(0, 3).join('|'));

const SECRET = 'test-webhook-secret';
const ID = '0b8f1c2e-3d4a-4b5c-8d6e-7f8091a2b3c4';
let updateId = 5000;
const telegram = (body: Record<string, unknown>) =>
  webhook(
    new NextRequest('https://lyra.example/api/webhooks/telegram', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': SECRET },
      body: JSON.stringify({ update_id: (updateId += 1), ...body }),
    }),
  );

describe('web sends, stops and ratings reach the ledger', () => {
  beforeEach(() => {
    process.env.TELEGRAM_WEBHOOK_SECRET = SECRET;
    hoisted.commands = [];
    hoisted.answer = () => ({ data: null });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('ok', { status: 200 })));
  });
  afterEach(() => void vi.unstubAllGlobals());

  it('counts an alert the account router sends', async () => {
    await dispatchNotificationEvent(notificationDb(baseTables()), { userId: 'u1', type: 'portfolio_risk', title: 'Risk', body: 'A holding changed state.' });
    expect(counted()).toContain('alert|slack|accepted');
  });

  it('counts an email unsubscribe once, not on the second visit', async () => {
    const row = (status: string) => fakeSupabase((call) => (call.op === 'select' ? { data: { id: 'sub-1', status } } : { data: null })).client;
    await unsubscribeById(row('active') as never, 'sub-1', 'link');
    await unsubscribeById(row('unsubscribed') as never, 'sub-1', 'link');
    expect(counted()).toEqual(['briefing|email|stopped']);
  });

  it('counts push being switched off', async () => {
    await pushOff(new NextRequest('https://lyra.example/api/push/unsubscribe', { method: 'POST', body: '{}' }));
    expect(counted()).toEqual(['alert|app|stopped']);
  });

  it('counts STOP from a subscribed chat', async () => {
    hoisted.answer = (call) => ((call as Call).table === 'briefing_subscribers' ? { data: [{ id: 'sub-1' }] } : { data: null });
    await telegram({ message: { message_id: 1, text: 'STOP', chat: { id: 901, type: 'private' }, from: { id: 901 } } });
    expect(counted()).toContain('briefing|telegram|stopped');
  });

  it('counts a thumb against the message it was under', async () => {
    hoisted.answer = (call) => ((call as Call).table === 'ai_runs' ? { data: { agent_name: 'morning_guide' } } : (call as Call).table === 'briefing_subscribers' ? { data: { id: 'sub-1' } } : { data: null });
    await telegram({ callback_query: { id: 'cb', from: { id: 902 }, data: `fb:${ID}:u`, message: { message_id: 55, chat: { id: 902 } } } });
    expect(counted()).toContain('morning_guide|telegram|rated_up');
  });
});
