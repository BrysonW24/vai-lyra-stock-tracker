import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => store.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => { store.set(key, value); return true; },
}));

import { fillGaps, joinPrices, readUsPrices } from '../us-prices';
import { PAST_PRICES } from '../us-prices-past';

/** An answer in the service's own shape, newest first as it sends them. */
const answer = (rows: [string, string, string][], seriesID = 'CUUR0000SA0') => ({
  status: 'REQUEST_SUCCEEDED',
  Results: { series: [{ seriesID, data: rows.map(([year, period, value]) => ({ year, period, value, footnotes: [{}] })) }] },
});
/** Jun to Aug 1926, so the next month is Sep 1926. */
const past = [100, 101, 102];

describe('the months kept here', () => {
  it('run from Jun 1926 to Nov 2026 with only Oct 2025 unpublished', () => {
    expect(PAST_PRICES).toHaveLength(1206);
    expect(PAST_PRICES.flatMap((level, i) => (level === null ? [i] : []))).toEqual([(2025 - 1926) * 12 + 4]);
    expect([PAST_PRICES[0], PAST_PRICES[(1980 - 1926) * 12 - 5], PAST_PRICES.at(-1)]).toEqual([17.7, 77.8, 336.04]);
  });
  it('never jump by more than prices ever have in a month', () => {
    const levels = fillGaps(PAST_PRICES);
    expect(Math.max(...levels.slice(1).map((level, i) => Math.abs(level / levels[i]! - 1)))).toBeLessThan(0.06);
  });
});

describe('fillGaps', () => {
  it('fills one month between its neighbours and leaves missing ones off the end', () => {
    expect(fillGaps([100, null, 121, null])).toEqual([100, 110, 121]);
  });
  it('refuses two together', () => {
    expect(() => fillGaps([100, null, null, 121])).toThrow('missing together');
  });
});

describe('joinPrices', () => {
  it('puts new months after the kept ones, and skips the yearly average', () => {
    expect(joinPrices(past, answer([['1926', 'M13', '99'], ['1926', 'M10', '104'], ['1926', 'M09', '103'], ['1926', 'M08', '102']]))).toEqual([100, 101, 102, 103, 104]);
  });
  it('keeps an unpublished month as unknown', () => {
    expect(joinPrices(past, answer([['1926', 'M10', '104'], ['1926', 'M09', '-'], ['1926', 'M08', '102']]))).toEqual([100, 101, 102, null, 104]);
  });
  it.each([
    ['a new base year', answer([['1926', 'M09', '51.5'], ['1926', 'M08', '51']]), 'changed its base'],
    ['a month left out', answer([['1926', 'M10', '104'], ['1926', 'M08', '102']]), 'missing from the answer'],
    ['nothing in common', answer([['1926', 'M09', '103']]), 'nothing to check'],
    ['another series', answer([['1926', 'M08', '102']], 'CUUR0000SA0E'), 'not the series'],
  ])('refuses %s', (_, wrong, why) => {
    expect(() => joinPrices(past, wrong)).toThrow(why);
  });
  it('refuses an answer that says it failed', () => {
    expect(() => joinPrices(past, { status: 'REQUEST_NOT_PROCESSED', message: ['daily threshold'], Results: {} })).toThrow();
  });
});

describe('readUsPrices', () => {
  beforeEach(() => store.clear());

  it('adds a new month and gives the day it was read', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(answer([['2026', 'M12', '336.5'], ['2026', 'M11', '336.040']]))));
    const { levels, readOn } = await readUsPrices();
    expect([levels.length, levels.at(-1)]).toEqual([1207, 336.5]);
    expect(readOn).toBe(new Date().toISOString().slice(0, 10));
  });
  it('falls back to the kept months, and asks only once while resting', async () => {
    const fetched = vi.fn(async () => new Response('busy', { status: 503 }));
    vi.stubGlobal('fetch', fetched);
    expect(await readUsPrices()).toMatchObject({ firstMonth: '1926-06', readOn: '2026-12-24' });
    expect((await readUsPrices()).levels).toHaveLength(1206);
    expect(fetched).toHaveBeenCalledTimes(1);
  });
});
