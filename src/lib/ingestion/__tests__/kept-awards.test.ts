/**
 * USAspending is slow and sometimes silent. The page gets what is kept at once, waits a short time when nothing
 * is, and a read nobody answered never becomes "no contracts" or replaces the last good answer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCacheForTests } from '@/lib/cache';
import { resetGovAwardsForTests, resolveGovAwards, usaspendingWatchlist, type FetchImpl } from '../usaspending';

const HOUR = 3_600_000;
const all = usaspendingWatchlist();
const nameIn = (init: RequestInit) => (JSON.parse(String(init.body)).filters.recipient_search_text as string[])[0]!;
const reply = (name: string, amount: number) => ({
  ok: true, status: 200,
  json: async () => ({ results: [{ 'Award ID': 'A-1', 'Recipient Name': name, 'Awarding Agency': 'NASA', 'Award Amount': amount, 'Start Date': '2026-12-01', Description: 'Real returned row' }] }),
});
const answers = (amount = 5_000_000): FetchImpl => async (_url, init) => reply(nameIn(init), amount);
/** Never answers. Like the real thing, it ends only when the caller gives up. */
const silent: FetchImpl = (_url, init) => new Promise((_resolve, reject) => {
  init.signal!.addEventListener('abort', () => reject(new Error('This operation was aborted')));
});
const slow = (ms: number): FetchImpl => (url, init) => new Promise((resolve) => { setTimeout(() => void answers()(url, init).then(resolve), ms); });
const read = (fetchImpl: FetchImpl) => resolveGovAwards({ fetchImpl, useCache: true });
const at = () => new Date().toISOString();

beforeEach(() => {
  resetCacheForTests();
  resetGovAwardsForTests();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-24T00:00:00Z'));
});
afterEach(() => { vi.useRealTimers(); });

/** Runs a read to its answer, and says how long the reader waited for it. */
async function waited(fetchImpl: FetchImpl) {
  const from = Date.now();
  const asking = read(fetchImpl).then((result) => ({ result, ms: Date.now() - from }));
  await vi.advanceTimersByTimeAsync(8_000);
  return asking;
}

describe('contracts from a slow source', () => {
  it('with nothing kept and no answer, says the read failed after eight seconds, never that there are none', async () => {
    const { result, ms } = await waited(silent);
    expect(ms).toBe(8_000);
    expect(result.readStatus).toBe('failed');
    expect(result.recipientsSucceeded).toBe(0);
    // The asking ends by itself, inside the route's minute.
    let ended = false;
    void result.rest!.then(() => { ended = true; });
    await vi.advanceTimersByTimeAsync(33_000);
    expect(ended).toBe(true);
  });

  it('finishes a slow read behind the page, and the next reader has all of it', async () => {
    const { result } = await waited(slow(5_000));
    expect(result.readStatus).toBe('partial');
    expect(result.recipientsSucceeded).toBe(4);
    await vi.advanceTimersByTimeAsync(40_000);
    expect((await result.rest!).recipientsSucceeded).toBeGreaterThan(20);
    const next = await waited(answers());
    expect(next.ms).toBe(0);
    expect(next.result.recipientsSucceeded).toBeGreaterThan(20);
  });

  it('shows what is kept at once, with its own time, while a new read goes on behind it', async () => {
    const first = at();
    expect((await waited(answers())).result.readStatus).toBe('complete');
    await vi.advanceTimersByTimeAsync(7 * HOUR);
    const old = await waited(slow(1_000));
    expect(old.ms).toBe(0);
    expect(old.result.readStatus).toBe('complete');
    expect(old.result.fetchedAt).toBe(first);
    expect(old.result.awards).toHaveLength(all.length);
    expect(old.result.awards.every((award) => award.readAt === first)).toBe(true);
    await vi.advanceTimersByTimeAsync(20_000);
    await old.result.rest;
    const fresh = await read(silent);
    expect(fresh.rest).toBeUndefined();
    expect(Date.parse(fresh.fetchedAt)).toBeGreaterThan(Date.parse(first) + 7 * HOUR - 1);
  });

  it('keeps the last good answer when the source goes silent, says so, and does not ask again for five minutes', async () => {
    const first = at();
    await waited(answers());
    await vi.advanceTimersByTimeAsync(7 * HOUR);
    const ask = vi.fn(silent);
    const { result } = await waited(ask);
    expect(result.sourceSilent).toBeUndefined();
    await vi.advanceTimersByTimeAsync(40_000);
    await result.rest;
    const asked = ask.mock.calls.length;
    const after = await read(ask);
    expect(after).toMatchObject({ sourceSilent: true, readStatus: 'complete', fetchedAt: first });
    expect(after.awards).toHaveLength(all.length);
    expect(ask.mock.calls.length).toBe(asked);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect((await read(ask)).rest).toBeDefined();
    await vi.advanceTimersByTimeAsync(0);
    expect(ask.mock.calls.length).toBeGreaterThan(asked);
  });

  it('a company that fails keeps its earlier answer and its earlier time, beside the new ones', async () => {
    const first = at();
    await waited(answers(5_000_000));
    await vi.advanceTimersByTimeAsync(7 * HOUR);
    const lost = all[0]!;
    const oneDown: FetchImpl = async (url, init) => (nameIn(init) === lost.recipient ? { ok: false, status: 400, json: async () => ({}) } : answers(9_000_000)(url, init));
    const { result } = await waited(oneDown);
    const now = await result.rest!;
    const row = (symbol: string) => now.awards.find((award) => award.tickers[0] === symbol)!;
    expect(row(lost.symbol)).toMatchObject({ amountUsd: 5_000_000, readAt: first });
    expect(row(all[1]!.symbol).amountUsd).toBe(9_000_000);
    expect(now.fetchedAt).toBe(first);
  });

  it('two readers at once share one read', async () => {
    const ask = vi.fn(answers());
    const [a, b] = await Promise.all([waited(ask), read(ask)]);
    expect(a.result.awards).toHaveLength(all.length);
    expect(b.recipientsQueried).toBe(all.length);
    expect(ask.mock.calls.length).toBe(all.length);
  });

  it('gives every company its turn, however many never answer', async () => {
    // The first eight on the list never answer. The rest take ten seconds each.
    const stuck = new Set(all.slice(0, 8).map((entry) => entry.recipient));
    const asked: string[] = [];
    const some: FetchImpl = (url, init) => {
      asked.push(nameIn(init));
      return stuck.has(nameIn(init)) ? silent(url, init) : slow(10_000)(url, init);
    };
    const first = await waited(some);
    await vi.advanceTimersByTimeAsync(40_000);
    await first.result.rest;
    expect(new Set(asked)).toEqual(stuck);
    for (let pass = 0; pass < 3; pass += 1) {
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      const { result } = await waited(some);
      await vi.advanceTimersByTimeAsync(40_000);
      await result.rest;
    }
    expect((await waited(some)).result.recipientsSucceeded).toBe(all.length - stuck.size);
    await vi.advanceTimersByTimeAsync(40_000);
  });

  it('goes on the next day from where the last pass stopped', async () => {
    const asked: string[] = [];
    const ten: FetchImpl = (url, init) => { asked.push(nameIn(init)); return slow(10_000)(url, init); };
    const pass = async () => {
      asked.length = 0;
      const { result } = await waited(ten);
      await vi.advanceTimersByTimeAsync(45_000);
      await result.rest;
      return [...asked];
    };
    const today = await pass();
    expect(today.length).toBeLessThan(all.length);
    await vi.advanceTimersByTimeAsync(24 * HOUR);
    const tomorrow = await pass();
    expect(tomorrow.slice(0, all.length - today.length).some((name) => today.includes(name))).toBe(false);
  });

  it('drops one company’s answer when it is itself over 30 days old, though the others were saved since', async () => {
    await waited(answers());
    const lost = all[0]!;
    const oneDown: FetchImpl = async (url, init) => (nameIn(init) === lost.recipient ? { ok: false, status: 400, json: async () => ({}) } : answers()(url, init));
    for (const days of [20, 11]) {
      await vi.advanceTimersByTimeAsync(days * 24 * HOUR);
      const { result } = await waited(oneDown);
      await result.rest;
    }
    const { result } = await waited(oneDown);
    expect(result.awards.some((award) => award.tickers[0] === lost.symbol)).toBe(false);
    expect(result).toMatchObject({ readStatus: 'partial', recipientsSucceeded: all.length - 1 });
  });

  it('one company that never answers is a part answer, not a silent source', async () => {
    const lost = all[0]!;
    const oneDown: FetchImpl = async (url, init) => (nameIn(init) === lost.recipient ? { ok: false, status: 400, json: async () => ({}) } : answers()(url, init));
    await waited(oneDown);
    const again = await waited(oneDown);
    await again.result.rest;
    const { result } = await waited(oneDown);
    expect(result.rest).toBeUndefined();
    expect(result.readStatus).toBe('partial');
    expect(result.sourceSilent).toBeUndefined();
  });
});
