/** Every page asks for each name a reader holds. The store is asked for a name once in five minutes, not once a page. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCacheForTests, storePrefix } from '@/lib/cache';
import { readActions, readHoldingActions } from '@/lib/market/corporate-actions';
import { resetHoldsForTests } from '@/lib/server-hold';

const NOW = Date.parse('2026-12-10T20:00:00Z');
const NAMES = ['MADEA', 'MADEB', 'MADEC'];
const store = { asked: 0, kept: new Map<string, string>() };
const source = { asked: 0, fails: false };

const answer = (amount: number) => ({ currency: 'USD', dividends: [{ exDate: '2026-09-10', amount }], splits: [], readAt: '2026-12-10T19:00:00Z', source: 'live' });
const keep = (symbol: string, amount: number) => store.kept.set(`${storePrefix()}actions:v2:${symbol}`, JSON.stringify(answer(amount)));
const prices = (async () => {
  source.asked += 1;
  if (source.fails) return new Response('no', { status: 503 });
  return Response.json({ chart: { result: [{ meta: { currency: 'USD', exchangeTimezoneName: 'America/New_York' } }] } });
}) as unknown as typeof fetch;

beforeEach(() => {
  Object.assign(store, { asked: 0, kept: new Map() });
  Object.assign(source, { asked: 0, fails: false });
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://store.test');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'made-up');
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    store.asked += 1;
    const [command, key, value] = JSON.parse(String(init.body)) as string[];
    if (command === 'SET') store.kept.set(key, value);
    return Response.json({ result: command === 'GET' ? (store.kept.get(key) ?? null) : 'OK' });
  });
  vi.useFakeTimers();
  resetCacheForTests();
  resetHoldsForTests();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetCacheForTests();
  resetHoldsForTests();
});

describe('dividends and splits for the names a reader holds', () => {
  it('ask the store once for each name, however many pages are opened', async () => {
    NAMES.forEach((name) => keep(name, 0.25));
    await Promise.all([readHoldingActions(NAMES, NOW, prices), readHoldingActions(NAMES, NOW, prices)]);
    const again = await readHoldingActions(NAMES, NOW, prices);
    expect(again.MADEA!.dividends).toEqual([{ exDate: '2026-09-10', amount: 0.25 }]);
    expect(store.asked).toBe(3);
    expect(source.asked).toBe(0);
  });

  it('are read from the store again after five minutes', async () => {
    keep('MADEA', 0.25);
    await readActions('MADEA', NOW, prices);
    keep('MADEA', 0.3);
    vi.advanceTimersByTime(299_000);
    expect((await readActions('MADEA', NOW, prices))!.dividends[0]!.amount).toBe(0.25);
    vi.advanceTimersByTime(1_000);
    expect((await readActions('MADEA', NOW, prices))!.dividends[0]!.amount).toBe(0.3);
  });

  it('are asked for again at once after a read that failed', async () => {
    source.fails = true;
    expect(await readActions('MADEA', NOW, prices)).toBeNull();
    source.fails = false;
    expect((await readActions('MADEA', NOW, prices))!.source).toBe('live');
    expect(source.asked).toBe(2);
  });

  it('give each caller its own copy, so one cannot change what the next is told', async () => {
    keep('MADEA', 0.25);
    (await readActions('MADEA', NOW, prices))!.dividends.length = 0;
    expect((await readActions('MADEA', NOW, prices))!.dividends).toHaveLength(1);
  });

  it('are held for a hundred names at most, and the oldest goes first', async () => {
    const many = Array.from({ length: 101 }, (_, i) => `M${String(i).padStart(3, '0').replace(/\d/g, (d) => 'ABCDEFGHIJ'[Number(d)]!)}`);
    for (const name of many) {
      keep(name, 0.25);
      await readActions(name, NOW, prices);
    }
    await readActions(many[100]!, NOW, prices);
    expect(store.asked).toBe(101);
    await readActions(many[0]!, NOW, prices);
    expect(store.asked).toBe(102);
  });
});
