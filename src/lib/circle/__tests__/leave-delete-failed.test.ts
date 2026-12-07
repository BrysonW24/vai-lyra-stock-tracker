import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DeliveryRecord } from '@/lib/notifications/types';
import { erasePerson } from '@/lib/person-data';
import { handleCircleMessage, type CircleIo, type InboundMessage } from '../handle';
import { circleDb, type CircleDb } from '../members-db';
import { CircleStore, type CircleMember } from '../store';
import { fakeRedis } from './fake-redis';

const dbDown = vi.hoisted(() => ({ save: async () => false, remove: async () => false, read: async () => null }));
vi.mock('../members-db', async (original) => ({ ...(await original<typeof import('../members-db')>()), circleDb: vi.fn(() => dbDown) }));

const sam: CircleMember = { chatId: '1001', name: 'Sam', role: 'member', joinedAt: '2026-12-01T00:00:00.000Z', topics: [], holdings: ['NVDA'], reads: { morning: true, evening: true }, paused: false };
const owner: CircleMember = { ...sam, chatId: '9000', name: 'Ari', role: 'owner' };

function setUp() {
  let up = false;
  const db: CircleDb = { save: async () => true, remove: async () => up, read: async () => null };
  const fake = fakeRedis();
  const store = new CircleStore(fake.redis, db);
  const sent: Array<{ chatId: string; text: string }> = [];
  const io = {
    store,
    send: async (chatId: string, text: string) => {
      sent.push({ chatId, text });
      return { status: 'sent' } as DeliveryRecord;
    },
    typing: async () => ({ ok: true }),
    later: () => {},
    config: { inviteCode: 'invite-code-123456', ownerCode: 'owner-code-1234567', maxMembers: 4, botUsername: 'lyra_test_bot', groupChatId: '-500' },
    now: () => new Date('2026-12-06T22:00:00Z'),
  } as unknown as CircleIo;
  let updateId = 0;
  const say = async (chatId: string, text: string) => {
    await handleCircleMessage({ chatId, chatType: 'private', text, firstName: 'Sam', updateId: ++updateId, replyTo: null } as unknown as InboundMessage, io);
    return sent.filter((entry) => entry.chatId === chatId).at(-1)?.text ?? '';
  };
  return { store, sent, say, redis: fake.redis, comeBack: () => (up = true) };
}

afterEach(() => delete process.env.CIRCLE_STORE);

describe.each(['copy', 'postgres'])('the database delete fails with CIRCLE_STORE=%s', (mode) => {
  it('/leave says it did not go through, keeps the record, and a second /leave finishes', async () => {
    process.env.CIRCLE_STORE = mode;
    const h = setUp();
    await h.store.saveMember(owner);
    await h.store.saveMember(sam);

    const first = await h.say('1001', '/leave');
    expect(first).toContain('The delete did not go through');
    expect(first).toContain('Send /leave again');
    expect(first).not.toContain('forgotten');
    expect(await h.store.memberIds()).toEqual(['9000']);
    expect(await h.store.getMember('1001')).not.toBeNull();
    expect(h.sent.some((entry) => entry.chatId === '9000')).toBe(false);

    h.comeBack();
    expect(await h.say('1001', '/leave')).toContain('Lyra has forgotten you');
    expect(await h.store.getMember('1001')).toBeNull();
  });

  it('/kick says it did not go through, tells the member nothing, and can be run again', async () => {
    process.env.CIRCLE_STORE = mode;
    const h = setUp();
    await h.store.saveMember(owner);
    await h.store.saveMember(sam);

    const first = await h.say('9000', '/kick Sam');
    expect(first).toContain('The delete did not go through');
    expect(first).not.toContain('Removed');
    expect(h.sent.some((entry) => entry.chatId === '1001')).toBe(false);
    expect((await h.store.getMember('1001'))?.paused).toBe(true);

    h.comeBack();
    expect(await h.say('9000', '/kick Sam')).toContain('Removed Sam');
    expect(await h.store.getMember('1001')).toBeNull();
  });

  it('a kicked member cannot resume, take the owner link or get announcements until the delete goes through', async () => {
    process.env.CIRCLE_STORE = mode;
    const h = setUp();
    await h.store.saveMember(owner);
    await h.store.saveMember(sam);
    await h.say('9000', '/kick Sam');

    expect(await h.say('1001', '/resume')).toContain('your reads stay off');
    expect(await h.say('1001', '/start oowner-code-1234567')).toContain('your reads stay off');
    expect(await h.store.getMember('1001')).toMatchObject({ paused: true, removing: true, role: 'member' });
    await h.say('9000', '/announce quiet week');
    expect(h.sent.some((entry) => entry.chatId === '1001' && entry.text.includes('quiet week'))).toBe(false);
  });

  it('someone whose /leave failed stays off the reads, whatever they send next', async () => {
    process.env.CIRCLE_STORE = mode;
    const h = setUp();
    await h.store.saveMember(sam);
    await h.say('1001', '/leave');

    expect(await h.say('1001', '/resume')).toContain('your reads stay off');
    await h.say('1001', '/add AMD');
    expect((await h.store.members()).every((entry) => entry.paused)).toBe(true);
  });

  it('account deletion stops before the account is deleted', async () => {
    process.env.CIRCLE_STORE = mode;
    const fake = fakeRedis();
    const deleteUser = vi.fn(async () => ({ error: null }));
    const query = (table: string) => {
      const data = table === 'notification_channels' ? [{ destination: '1001' }] : [];
      const q: Record<string, unknown> = { then: (done: (v: unknown) => void) => done({ data, error: null }) };
      for (const step of ['select', 'eq', 'in', 'ilike', 'not', 'or', 'order', 'limit', 'delete', 'maybeSingle', 'range']) q[step] = () => q;
      return q;
    };
    const admin = { from: query, rpc: async () => ({ data: [], error: null }), auth: { admin: { deleteUser } } } as unknown as SupabaseClient;
    await expect(erasePerson(admin, { userId: 'u1', email: null }, { redis: fake.redis, sharedStore: true })).rejects.toThrow('circle_members');
    expect(deleteUser).not.toHaveBeenCalled();
    expect(circleDb).toHaveBeenCalled();
  });
});

describe('with CIRCLE_STORE unset', () => {
  it('/leave answers and deletes as before, whatever the database says', async () => {
    const h = setUp();
    await h.store.saveMember(sam);
    expect(await h.say('1001', '/leave')).toContain('Lyra has forgotten you');
    expect(await h.store.getMember('1001')).toBeNull();
  });
});
