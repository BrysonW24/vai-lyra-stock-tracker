/** One page reads every economic series, and Home reads them twice. Each is asked of the store once in a few minutes. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCacheForTests } from '@/lib/cache';
import { resetHoldsForTests } from '@/lib/server-hold';
import { getEconomySnapshot, sourceOf } from '../snapshot';
import { CONTEXT_SERIES, ECONOMY_SERIES } from '../series';

const SPECS = [...ECONOMY_SERIES, ...CONTEXT_SERIES].flatMap((def) => (def.levels ? [def.source, def.levels] : [def.source]));
const CASH = ECONOMY_SERIES.find((def) => def.source.agency === 'RBA')!;
const CPI = ECONOMY_SERIES.find((def) => def.id === 'cpi')!;
const liveKey = (spec: (typeof SPECS)[number]) => `economy:au:v1:${sourceOf(spec)}`;
const months = (value: number) => ['2026-08', '2026-09', '2026-10', '2026-11'].map((period) => ({ period, value }));

const redis = new Map<string, string>();
let asked: string[] = [];
const nobody = async () => ({ ok: false, status: 404, json: async () => null, text: async () => '' });
const read = (options: Parameters<typeof getEconomySnapshot>[0] = {}) => getEconomySnapshot({ fetchImpl: nobody, ...options });
const valueOf = async (id: string, options = {}) => (await read(options)).indicators.find((one) => one.id === id)?.value;

beforeEach(() => {
  redis.clear();
  asked = [];
  for (const spec of SPECS) redis.set(liveKey(spec), JSON.stringify(months(4)));
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://store.test');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'made-up');
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const [command, key, value] = JSON.parse(String(init.body)) as string[];
    if (command === 'GET') asked.push(key!.replace(/^lyra:(demo:)?/, ''));
    if (command === 'SET') redis.set(key!.replace(/^lyra:(demo:)?/, ''), value!);
    return Response.json({ result: command === 'GET' ? (redis.get(key!.replace(/^lyra:(demo:)?/, '')) ?? null) : 'OK' });
  });
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-10T02:00:00Z'));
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

describe('the economy figures', () => {
  it('are asked of the store once each when Home reads them twice, and not again for five minutes', async () => {
    const sources = new Set(SPECS.map(liveKey)).size;
    await Promise.all([read(), read({ charts: true, kept: true })]);
    expect(asked.length).toBe(sources);
    vi.advanceTimersByTime(299_000);
    await read();
    expect(asked.length).toBe(sources);
    vi.advanceTimersByTime(1_000);
    await read();
    expect(asked.length).toBe(sources * 2);
  });

  it('show a new figure within five minutes of it being stored', async () => {
    expect(await valueOf(CASH.id)).toBe(4);
    redis.set(liveKey(CASH.source), JSON.stringify(months(5)));
    vi.advanceTimersByTime(300_000);
    expect(await valueOf(CASH.id)).toBe(5);
  });

  it('are asked for again at once when one is missing', async () => {
    redis.delete(liveKey(CASH.source));
    await read();
    redis.set(liveKey(CASH.source), JSON.stringify(months(5)));
    expect(await valueOf(CASH.id)).toBe(5);
  });

  it('are not held past the moment the ABS next publishes', async () => {
    const { nextAbsReleaseAt } = await import('../release-dates');
    vi.setSystemTime(new Date('2026-10-01T00:00:00Z'));
    const release = nextAbsReleaseAt('cpi', new Date())!;
    vi.setSystemTime(new Date(release.getTime() - 60_000));
    await read();
    redis.set(liveKey(CPI.source), JSON.stringify(months(9)));
    vi.setSystemTime(new Date(release.getTime() + 1_000));
    asked = [];
    await read();
    expect(asked).toContain(liveKey(CPI.source));
  });

  it('ask far less while the ABS is being left alone, and show its answer within a minute', async () => {
    vi.setSystemTime(new Date('2026-12-27T02:00:00Z'));
    const abs = SPECS.filter((spec) => spec.agency === 'ABS');
    for (const spec of abs) {
      const source = sourceOf(spec);
      redis.delete(liveKey(spec));
      redis.set(`economy:au:unanswered:v1:${source}`, 'true');
      redis.set(`economy:au:kept:v1:${source}`, JSON.stringify({ source, period: '2026-11', readAt: '2026-12-20T00:00:00Z', observations: months(3) }));
    }
    const first = (await read({ kept: true })).indicators;
    const before = asked.length;
    expect((await read({ kept: true })).indicators).toEqual(first);
    expect(asked.length).toBe(before);
    redis.set(liveKey(CPI.source), JSON.stringify(months(9)));
    vi.advanceTimersByTime(60_000);
    const cpi = (await read({ kept: true })).indicators.find((one) => one.id === 'cpi');
    expect(cpi?.provenance).toBe('live');
  });
});
