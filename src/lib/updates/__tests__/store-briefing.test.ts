/**
 * The briefing's half of the updates store, against an in-memory stand-in for Upstash: a briefing is
 * kept under its date, the date index stays newest first without repeats, "latest" never moves
 * backwards, and a rehearsal never touches what readers see. With no shared store every call throws
 * - a briefing "published" to one instance's memory is published to nobody.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const redis = vi.hoisted(() => ({ configured: true, data: new Map<string, string>(), commands: [] as Array<(string | number)[]> }));

vi.mock('@/lib/cache', () => ({
  sharedStoreConfigured: () => redis.configured,
  storePrefix: () => 'lyra:',
  upstashCommand: async (command: (string | number)[]) => {
    redis.commands.push(command);
    const [verb, key, value] = command;
    if (verb === 'GET') return redis.data.get(String(key)) ?? null;
    if (verb === 'SET') {
      redis.data.set(String(key), String(value));
      return 'OK';
    }
    throw new Error(`unexpected command ${String(verb)}`);
  },
}));

import { listBriefingDates, loadBriefing, loadRecentBriefings, saveBriefing, saveBriefingRehearsal, StoreUnavailableError, type StoredBriefing } from '../store';

const briefing = (date: string, headline = 'Story'): StoredBriefing => ({ kind: 'briefing', date, publishedAt: `${date}T09:40:00.000Z`, payload: { date, items: [{ headline }] } });

describe('the briefing store', () => {
  beforeEach(() => {
    redis.configured = true;
    redis.data.clear();
    redis.commands.length = 0;
  });

  it('keeps a briefing under its date for 400 days and reads it back', async () => {
    await saveBriefing(briefing('2026-11-19'));
    expect(await loadBriefing('2026-11-19')).toEqual(briefing('2026-11-19'));
    const set = redis.commands.find((command) => command[0] === 'SET' && command[1] === 'lyra:updates:briefing:2026-11-19')!;
    expect(set.slice(3)).toEqual(['EX', 400 * 86_400]);
  });

  it('indexes dates newest first, once each, and never moves "latest" backwards', async () => {
    await saveBriefing(briefing('2026-11-18'));
    await saveBriefing(briefing('2026-11-19'));
    await saveBriefing(briefing('2026-11-17'));
    await saveBriefing(briefing('2026-11-19', 'Replaced'));
    expect(await listBriefingDates()).toEqual(['2026-11-19', '2026-11-18', '2026-11-17']);
    expect(redis.data.get('lyra:updates:latest-briefing')).toBe('2026-11-19');
    const recent = await loadRecentBriefings(2);
    expect(recent.map((entry) => entry.date)).toEqual(['2026-11-19', '2026-11-18']);
    expect((recent[0]!.payload.items as Array<{ headline: string }>)[0]!.headline).toBe('Replaced');
  });

  it('keeps a rehearsal apart from what readers see', async () => {
    await saveBriefingRehearsal(briefing('2026-11-19'));
    expect(await loadBriefing('2026-11-19')).toBeNull();
    expect(await listBriefingDates()).toEqual([]);
    expect(redis.data.has('lyra:updates:rehearsal:briefing:2026-11-19')).toBe(true);
  });

  it('ignores an index entry that is not a date', async () => {
    redis.data.set('lyra:updates:briefing-dates', JSON.stringify(['2026-11-19', 'junk', 7]));
    expect(await listBriefingDates()).toEqual(['2026-11-19']);
  });

  it('refuses to work without a shared store', async () => {
    redis.configured = false;
    await expect(saveBriefing(briefing('2026-11-19'))).rejects.toBeInstanceOf(StoreUnavailableError);
    await expect(listBriefingDates()).rejects.toBeInstanceOf(StoreUnavailableError);
  });
});
