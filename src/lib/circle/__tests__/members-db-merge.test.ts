import { afterEach, describe, expect, it } from 'vitest';
import type { CircleDb } from '../members-db';
import { CircleStore, type CircleMember } from '../store';
import { fakeRedis } from './fake-redis';

const at = '2026-12-06T22:00:00.000Z';
const sam: CircleMember = { chatId: '42', name: 'Sam', role: 'member', joinedAt: '2026-12-01T00:00:00.000Z', topics: [], holdings: ['NVDA'], reads: { morning: true, evening: true }, paused: false };
const onlyInRedis = {
  learning: false,
  asked: [{ symbol: 'AMD', at }],
  noticed: [{ symbol: 'TSM', at }],
  questionAt: at,
  checkIn: { at, ticks: [] },
  cuesSent: [{ symbol: 'NVDA', url: 'https://example.com/a', date: '2026-12-06' }],
  fewerCues: true,
  setup: { awaitingNames: true, at },
};

/** A database that holds only the columns of circle_members, as migration 070 does. */
function columnsOnly(): CircleDb {
  const rows = new Map<string, CircleMember>();
  return {
    save: async (m) => {
      const { chatId, name, role, joinedAt, topics, capTiers, holdings, muted, reads, paused, pausedBy } = m;
      rows.set(chatId, { chatId, name, role, joinedAt, topics, capTiers, holdings, muted, reads, paused, pausedBy });
      return true;
    },
    remove: async () => true,
    read: async (ids) => new Map(ids.filter((id) => rows.has(id)).map((id) => [id, rows.get(id)!])),
  };
}

afterEach(() => delete process.env.CIRCLE_STORE);

describe.each(['copy', 'postgres'])('what the database row does not hold, with CIRCLE_STORE=%s', (mode) => {
  it('keeps an opt-out and every other Redis-only field, through a save', async () => {
    process.env.CIRCLE_STORE = mode;
    const store = new CircleStore(fakeRedis().redis, columnsOnly());
    await store.saveMember({ ...sam, ...onlyInRedis });
    const read = (await store.getMember('42'))!;
    expect(read).toMatchObject(onlyInRedis);
    await store.saveMember({ ...read, paused: true });
    expect((await store.members())[0]).toMatchObject({ ...onlyInRedis, paused: true });
  });

  it('reads a record with no noticing value as off', async () => {
    process.env.CIRCLE_STORE = mode;
    const { redis } = fakeRedis();
    const db = columnsOnly();
    await db.save(sam);
    await redis(['SET', 'lyra:circle:member:42', JSON.stringify(sam)]);
    expect((await new CircleStore(redis, db).getMember('42'))?.learning).toBe(false);
  });

  it('leaves noticing on for someone who joins now', async () => {
    process.env.CIRCLE_STORE = mode;
    const store = new CircleStore(fakeRedis().redis, columnsOnly());
    await store.saveMember(sam);
    expect((await store.getMember('42'))?.learning).toBe(true);
  });
});

describe('with CIRCLE_STORE unset', () => {
  it('reads a record with no noticing value as before', async () => {
    const { redis } = fakeRedis();
    await redis(['SET', 'lyra:circle:member:42', JSON.stringify(sam)]);
    expect((await new CircleStore(redis, columnsOnly()).getMember('42'))?.learning).toBe(true);
  });
});
