import { describe, expect, it } from 'vitest';
import { backfill } from '../../backfill-circle-members.mjs';

const records = { 'lyra:circle:member:1': JSON.stringify({ chatId: '1', dbBehind: true }), 'lyra:circle:member:2': 'not json' };

function fake() {
  const writes = [];
  const redis = async ([verb, key, value]) => {
    if (verb === 'SMEMBERS') return ['1', '2'];
    if (verb === 'SET') writes.push([key, value]);
    return records[key] ?? null;
  };
  return { redis, writes };
}

describe('circle backfill', () => {
  it('counts without writing unless told to', async () => {
    const saved = [];
    const { redis, writes } = fake();
    expect(await backfill({ redis, save: async (m) => saved.push(m), write: false })).toEqual({ members: 2, unreadable: 1, copied: 0, failed: 0 });
    expect(saved).toEqual([]);
    expect(writes).toEqual([]);
  });

  it('copies each readable record and clears its behind mark', async () => {
    const saved = [];
    const { redis, writes } = fake();
    expect(await backfill({ redis, save: async (m) => saved.push(m), write: true })).toEqual({ members: 2, unreadable: 1, copied: 1, failed: 0 });
    expect(saved).toEqual([{ chatId: '1' }]);
    expect(writes).toEqual([['lyra:circle:member:1', JSON.stringify({ chatId: '1' })]]);
  });
});
