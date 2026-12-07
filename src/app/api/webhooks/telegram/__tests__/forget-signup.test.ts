/** /forget in a chat deletes that chat's own ended briefing sign-up, and nothing else. */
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
import { menuFor } from '@/lib/notifications/telegram-menu';
import { POST } from '../route';

const DELETED = 'Your ended briefing sign-up for this chat is deleted, with any ratings and written replies on it.';
const SAVED = { ...process.env };
let id = 7000;

type Row = { id: string; telegram_chat_id: string; status: string };
let rows: Row[] = [];
let reactions: string[] = [];

/** briefing_subscribers and content_feedback, held in memory and filtered as asked. */
function tables(raw: unknown): Answer {
  const call = raw as Call;
  const matches = (row: Record<string, unknown>) =>
    call.filters.every(([op, column, value]) => (op === 'in' ? (value as unknown[]).includes(row[column]) : row[column] === value));
  if (call.table === 'content_feedback' && call.op === 'delete') {
    reactions = reactions.filter((subscriber_id) => !matches({ subscriber_id }));
  }
  if (call.table !== 'briefing_subscribers') return { data: null };
  const found = rows.filter((row) => matches(row));
  if (call.op === 'delete') rows = rows.filter((row) => !found.includes(row));
  if (call.op === 'update') for (const row of found) Object.assign(row, call.payload as Partial<Row>);
  return { data: found.map((row) => ({ ...row })) };
}

async function send(text: string, chat: number, member = false): Promise<string> {
  id += 1;
  if (member) {
    await new CircleStore().saveMember({ chatId: String(chat), name: 'Sam', role: 'member', joinedAt: '2026-12-01T00:00:00.000Z', topics: [], holdings: [], reads: { morning: true, evening: true }, paused: true });
  }
  await POST(
    new NextRequest('https://lyra.example/api/webhooks/telegram', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'test-webhook-secret' },
      body: JSON.stringify({ update_id: id, message: { message_id: id, text, chat: { id: chat, type: 'private' }, from: { id: chat, first_name: 'Sam' } } }),
    }),
  );
  return hoisted.sent.at(-1)!;
}

const ids = () => rows.map((row) => row.id);

describe('/forget and an ended briefing sign-up', () => {
  beforeEach(() => {
    process.env.TELEGRAM_WEBHOOK_SECRET = 'test-webhook-secret';
    process.env.CIRCLE_INVITE_CODE = 'invite-code-123456';
    hoisted.sent = [];
    hoisted.answer = tables;
    rows = [
      { id: 'mine', telegram_chat_id: '41', status: 'unsubscribed' },
      { id: 'theirs', telegram_chat_id: '42', status: 'unsubscribed' },
    ];
    reactions = ['mine', 'theirs'];
  });
  afterAll(() => {
    process.env = SAVED;
  });

  it.each([false, true])('deletes the chat its own ended sign-up and says so (circle member: %s)', async (member) => {
    const chat = member ? 43 : 41;
    rows[0]!.telegram_chat_id = String(chat);
    const reply = await send('/forget', chat, member);
    expect(reply).toContain(DELETED);
    expect(reply.includes('our conversation is wiped')).toBe(member);
    expect(ids()).toEqual(['theirs']);
    expect(reactions).toEqual(['theirs']);
    expect(hoisted.sent).toHaveLength(1);
  });

  it('ignores anything typed after the command', async () => {
    await send('/forget 42', 41);
    expect(ids()).toEqual(['theirs']);
  });

  it('leaves a sign-up that is still on, and says to send STOP first', async () => {
    rows[0]!.status = 'active';
    expect(await send('/forget', 41)).toContain('send STOP first');
    expect(ids()).toEqual(['mine', 'theirs']);
  });

  it('is named by the STOP that ends a sign-up, and then works', async () => {
    rows[0]!.status = 'active';
    expect(await send('STOP', 41)).toContain('Send /forget here to delete the ended sign-up.');
    expect(await send('/forget', 41)).toContain(DELETED);
    expect(ids()).toEqual(['theirs']);
  });

  it('is named to a circle member with the conversation it also wipes', async () => {
    rows[0] = { id: 'mine', telegram_chat_id: '44', status: 'active' };
    expect(await send('STOP', 44, true)).toContain('Send /forget here to delete the ended sign-up and wipe our conversation.');
  });

  it('is described in the menu by all it does', () => {
    for (const menu of ['member', 'owner'] as const) {
      expect(menuFor(menu).find((row) => row.command === 'forget')?.description).toBe('Wipe our conversation and any ended sign-up');
    }
  });

  it('says there was nothing when the table is not there', async () => {
    hoisted.answer = () => ({ error: { code: 'PGRST205' } });
    expect(await send('/forget', 41)).toContain('nothing was deleted');
  });

  it('says the ratings went when only the sign-up could not be deleted', async () => {
    hoisted.answer = (raw) => {
      const call = raw as Call;
      return call.op === 'delete' && call.table === 'briefing_subscribers' ? { error: { message: 'timeout' } } : tables(call);
    };
    const reply = await send('/forget', 41);
    expect(reply).toContain('Any ratings and written replies on your ended briefing sign-up are deleted, but the sign-up itself is not');
    expect(reply).not.toContain(DELETED);
    expect(ids()).toEqual(['mine', 'theirs']);
    expect(reactions).toEqual(['theirs']);
  });

  it('never claims a deletion that did not go through', async () => {
    hoisted.answer = (call) => ((call as Call).op === 'delete' ? { error: { message: 'timeout' } } : tables(call));
    const reply = await send('/forget', 41);
    expect(reply).toContain('send /forget again');
    expect(reply).not.toContain(DELETED);
  });
});
