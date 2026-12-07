import { afterEach, describe, expect, it } from 'vitest';
import type { CircleDb } from '../members-db';
import { CircleStore, type CircleMember, type RedisCommand } from '../store';

const member: CircleMember = { chatId: '42', name: 'Sam', role: 'member', joinedAt: '2026-12-01T00:00:00.000Z', topics: [], holdings: ['NVDA'], reads: { morning: true, evening: true }, paused: false };

function fakeRedis(): RedisCommand {
  const strings = new Map<string, string>();
  const sets = new Map<string, Set<string>>();
  const set = (key: string) => sets.get(key) ?? sets.set(key, new Set()).get(key)!;
  return async ([verb, key, value]) => {
    const k = String(key);
    if (verb === 'GET') return strings.get(k) ?? null;
    if (verb === 'SET') strings.set(k, String(value));
    if (verb === 'DEL') strings.delete(k);
    if (verb === 'SADD') set(k).add(String(value));
    if (verb === 'SREM') set(k).delete(String(value));
    if (verb === 'SMEMBERS') return [...set(k)];
    return null;
  };
}

function fakeDb(saves = true) {
  const rows = new Map<string, CircleMember>();
  const removed: string[] = [];
  const db: CircleDb = {
    save: async (m) => {
      if (saves) rows.set(m.chatId, m);
      return saves;
    },
    remove: async (id) => void removed.push(id), // the row is left behind, as when the delete fails
    read: async (ids) => new Map(ids.filter((id) => rows.has(id)).map((id) => [id, rows.get(id)!])),
  };
  return { db, rows, removed };
}

afterEach(() => delete process.env.CIRCLE_STORE);

describe('circle members in the database', () => {
  it('copies nothing and marks nothing while CIRCLE_STORE is unset', async () => {
    const redis = fakeRedis();
    const { db, rows } = fakeDb(false);
    await new CircleStore(redis, db).saveMember(member);
    expect(rows.size).toBe(0);
    expect(await redis(['GET', 'lyra:circle:member:42'])).not.toContain('dbBehind');
  });

  it('copies on copy, and reads from the copy only on postgres', async () => {
    process.env.CIRCLE_STORE = 'copy';
    const { db, rows } = fakeDb();
    const store = new CircleStore(fakeRedis(), db);
    await store.saveMember(member);
    rows.set('42', { ...rows.get('42')!, name: 'From the database' });
    expect((await store.getMember('42'))?.name).toBe('Sam');
    process.env.CIRCLE_STORE = 'postgres';
    expect((await store.getMember('42'))?.name).toBe('From the database');
  });

  it('keeps using Redis for a member whose copy failed', async () => {
    process.env.CIRCLE_STORE = 'postgres';
    const redis = fakeRedis();
    const good = fakeDb();
    await new CircleStore(redis, good.db).saveMember(member);
    const down = { ...good.db, save: async () => false };
    await new CircleStore(redis, down).saveMember({ ...member, paused: true });
    expect((await new CircleStore(redis, good.db).members())[0].paused).toBe(true);
  });

  it('never brings back someone who left, even if the database still has them', async () => {
    process.env.CIRCLE_STORE = 'postgres';
    const { db, removed } = fakeDb();
    const store = new CircleStore(fakeRedis(), db);
    await store.saveMember(member);
    await store.removeMember('42');
    expect(removed).toEqual(['42']);
    expect(await store.getMember('42')).toBeNull();
    expect(await store.members()).toEqual([]);
  });
});
