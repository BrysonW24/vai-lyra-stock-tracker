/** STOP in a confirmed chat takes it out of the account's download and deletion, so a circle member is told. */
import { NextRequest } from 'next/server';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FakeRedis } from '@/lib/circle/__tests__/fake-redis';
import { fakeSupabase, type Answer, type Call } from '@/lib/__tests__/fake-supabase';

const hoisted = vi.hoisted(() => ({ sent: [] as string[], fake: null as FakeRedis | null, answer: (_call: unknown) => ({ data: null }) as unknown }));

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
vi.mock('@/lib/circle/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/circle/store')>();
  const { fakeRedis } = await import('@/lib/circle/__tests__/fake-redis');
  hoisted.fake = fakeRedis();
  class InMemoryStore extends actual.CircleStore {
    constructor() {
      super(hoisted.fake!.redis);
    }
  }
  return { ...actual, CircleStore: InMemoryStore };
});
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (work: () => Promise<void>) => void work(),
}));

import { CircleStore } from '@/lib/circle/store';
import { POST } from '../route';

const STAYS = 'Your circle record stays until you send /leave here';
const NO_LONGER = 'no longer includes it';
const SAVED = { ...process.env };
let id = 5000;

async function stop(member: boolean): Promise<string> {
  id += 1;
  if (member) {
    await new CircleStore().saveMember({ chatId: String(id), name: 'Sam', role: 'member', joinedAt: '2026-12-01T00:00:00.000Z', topics: [], holdings: [], reads: { morning: true, evening: true }, paused: false });
  }
  await POST(
    new NextRequest('https://lyra.example/api/webhooks/telegram', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'test-webhook-secret' },
      body: JSON.stringify({ update_id: id, message: { message_id: id, text: 'STOP', chat: { id, type: 'private' }, from: { id, first_name: 'Sam' } } }),
    }),
  );
  return hoisted.sent.at(-1)!;
}

const table = (call: unknown) => (call as Call).table;
const connected = (call: unknown) => (['notification_channels', 'telegram_chat_proofs'].includes(table(call)) ? { data: { user_id: 'u1' } } : { data: null });

describe('STOP from a circle member', () => {
  beforeEach(() => {
    process.env.TELEGRAM_WEBHOOK_SECRET = 'test-webhook-secret';
    process.env.CIRCLE_INVITE_CODE = 'invite-code-123456';
    hoisted.sent = [];
    hoisted.answer = connected;
  });
  afterAll(() => {
    process.env = SAVED;
  });

  it('says the circle record stays, when the chat was confirmed for an account', async () => {
    const reply = await stop(true);
    expect(reply).toContain(STAYS);
    expect(reply).toContain(NO_LONGER);
  });

  it('says it too when the confirmation was all there was to withdraw', async () => {
    hoisted.answer = (call) => (table(call) === 'telegram_chat_proofs' ? { data: { user_id: 'u1' } } : { data: null });
    expect(await stop(true)).toContain(STAYS);
  });

  it('still says the record stays when STOP did not go through, without saying the account has let it go', async () => {
    hoisted.answer = (call) => ((call as Call).op === 'update' && table(call) === 'notification_channels' ? { error: { message: 'timeout' } } : connected(call));
    const reply = await stop(true);
    expect(reply).toContain('did not go through completely');
    expect(reply).toContain(STAYS);
    expect(reply).not.toContain(NO_LONGER);
  });

  it('does not say it when the circle store cannot say whether the chat is a member', async () => {
    const read = vi.spyOn(CircleStore.prototype, 'getMember').mockRejectedValue(new Error('timeout'));
    const reply = await stop(false);
    read.mockRestore();
    expect(reply).toContain("couldn't pause your circle reads");
    expect(reply).not.toContain(STAYS);
  });

  it('still says it for a known member whose pause could not be saved', async () => {
    const connectedMember = String(id + 1);
    await new CircleStore().saveMember({ chatId: connectedMember, name: 'Sam', role: 'member', joinedAt: '2026-12-01T00:00:00.000Z', topics: [], holdings: [], reads: { morning: true, evening: true }, paused: false });
    const save = vi.spyOn(CircleStore.prototype, 'saveMember').mockRejectedValue(new Error('timeout'));
    const reply = await stop(false);
    save.mockRestore();
    expect(reply).toContain("couldn't pause your circle reads");
    expect(reply).toContain(STAYS);
  });

  it('records the STOP against the reader\'s latest logged Telegram message', async () => {
    const writes: Call[] = [];
    hoisted.answer = (call) => {
      writes.push(call as Call);
      return table(call) === 'message_log' ? { data: { id: 'm1' } } : connected(call);
    };
    await stop(false);
    const event = writes.find((call) => call.table === 'message_events' && call.op === 'insert');
    expect(event?.payload).toMatchObject({ message_id: 'm1', user_id: 'u1', kind: 'stopped' });
  });

  it('adds nothing for a chat no account confirmed, or for someone not in the circle', async () => {
    hoisted.answer = () => ({ data: null });
    expect(await stop(true)).not.toContain(STAYS);
    hoisted.answer = connected;
    expect(await stop(false)).not.toContain(STAYS);
  });
});
