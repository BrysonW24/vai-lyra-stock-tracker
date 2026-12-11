/** The free pool's tripwire: a day it could not answer is counted, read back, and said once. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ shared: true, map: new Map<string, string>(), hashes: new Map<string, Record<string, number>>() }));

vi.mock('@/lib/cache', () => ({
  sharedStoreConfigured: () => store.shared,
  upstashCommand: async (cmd: (string | number)[]) => {
    const [op, key, third] = cmd as [string, string, string];
    if (op === 'HINCRBY') {
      const hash = store.hashes.get(key) ?? {};
      hash[third] = (hash[third] ?? 0) + 1;
      store.hashes.set(key, hash);
      return hash[third];
    }
    if (op === 'HMGET') return cmd.slice(2).map((f) => store.hashes.get(key)?.[String(f)]?.toString() ?? null);
    if (op === 'SET') {
      if (cmd.includes('NX') && store.map.has(key)) return null;
      store.map.set(key, third);
      return 'OK';
    }
    if (op === 'DEL') return store.map.delete(key) ? 1 : 0;
    return 1;
  },
}));

import { countPool, loadPoolTally, resetPoolTallyForTests } from '../pool-tally';

const NOW = Date.parse('2026-12-07T03:00:00Z');
let sent: string[] = [];
let telegramStatus = 200;

beforeEach(() => {
  store.shared = true;
  store.map.clear();
  store.hashes.clear();
  resetPoolTallyForTests();
  sent = [];
  telegramStatus = 200;
  vi.stubEnv('OPS_TELEGRAM_BOT_TOKEN', 'test-token');
  vi.stubEnv('OPS_TELEGRAM_CHAT_ID', '1');
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body).text);
    return { ok: telegramStatus === 200, status: telegramStatus };
  }));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('free pool tally', () => {
  it('counts each day and reads it back, newest first', async () => {
    await countPool('answered', NOW - 86_400_000);
    await countPool('answered', NOW);
    await countPool('could_not_answer', NOW);
    const tally = await loadPoolTally(2, NOW);
    expect(tally?.days).toEqual([
      { date: '2026-12-07', answered: 1, could_not_answer: 1, over_daily_ceiling: 0, house_fallback: 0 },
      { date: '2026-12-06', answered: 1, could_not_answer: 0, over_daily_ceiling: 0, house_fallback: 0 },
    ]);
  });

  it('tells the operator once a day, and never for an answered request', async () => {
    await countPool('answered', NOW);
    expect(sent).toEqual([]);
    await countPool('could_not_answer', NOW);
    await countPool('over_daily_ceiling', NOW);
    expect(sent).toHaveLength(1);
    await countPool('could_not_answer', NOW + 86_400_000);
    expect(sent).toHaveLength(2);
  });

  it('tries again when the message did not get through', async () => {
    telegramStatus = 500;
    await countPool('could_not_answer', NOW);
    telegramStatus = 200;
    await countPool('could_not_answer', NOW);
    expect(sent).toHaveLength(2);
  });

  it('counts a house-key fall-back without raising the operator alert', async () => {
    await countPool('house_fallback', NOW);
    expect(sent).toEqual([]);
    expect((await loadPoolTally(1, NOW))?.days[0].house_fallback).toBe(1);
  });

  it('without an ops chat it counts and sends nothing', async () => {
    vi.stubEnv('OPS_TELEGRAM_CHAT_ID', '');
    await countPool('could_not_answer', NOW);
    expect(sent).toEqual([]);
    expect((await loadPoolTally(1, NOW))?.days[0].could_not_answer).toBe(1);
  });

  it('without a shared store it says the counts are one instance', async () => {
    store.shared = false;
    await countPool('answered', NOW);
    expect(await loadPoolTally(1, NOW)).toMatchObject({ shared: false, days: [{ answered: 1 }] });
  });
});

import { sydneyTime } from '@/lib/ai/pool-tally';

describe('the operator alert names Sydney time, not UTC', () => {
  it('writes the failure in Sydney time', () => {
    expect(sydneyTime(Date.parse('2026-12-10T08:42:00Z'))).toBe('Thu, 10 Dec, 7:42 pm Sydney time');
    expect(sydneyTime(Date.parse('2026-07-10T08:42:00Z'))).toBe('Fri, 10 July, 6:42 pm Sydney time');
  });
});

describe('the tally buckets by the Sydney day', () => {
  beforeEach(() => resetPoolTallyForTests());
  it('counts 11:30pm Sydney (12:30 UTC the same day) and 9am Sydney the next morning (22:00 UTC) on different days', async () => {
    await countPool('answered', Date.parse('2026-12-07T12:30:00Z'));
    await countPool('answered', Date.parse('2026-12-07T22:00:00Z'));
    const tally = await loadPoolTally(2, Date.parse('2026-12-08T01:00:00Z'));
    expect(tally?.days.map((d) => [d.date, d.answered])).toEqual([['2026-12-08', 1], ['2026-12-07', 1]]);
  });

  it('lists seven distinct days across a daylight-saving change', async () => {
    const tally = await loadPoolTally(7, Date.parse('2026-04-06T02:00:00Z'));
    expect(new Set(tally?.days.map((d) => d.date)).size).toBe(7);
  });
});
