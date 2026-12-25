/** A name with no letter or number in it is not a ticker, so no price source is asked about one. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCacheForTests } from '@/lib/cache';
import { buildLiveSignal } from '@/lib/live-signals';
import { readHoldingActions } from '@/lib/market/corporate-actions';
import { readDailyCloses } from '@/lib/market/daily-closes';
import { readDayBars } from '@/lib/market/day-bars';
import { lookupMarketQuoteUncached } from '@/lib/market/quote';
import { fetchDailyBars } from '@/lib/world/fetch';

const asked: string[] = [];
beforeEach(() => {
  asked.length = 0;
  resetCacheForTests();
  for (const name of ['UPSTASH_REDIS_REST_URL', 'KV_REST_API_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_URL', 'EODHD_API_KEY']) vi.stubEnv(name, '');
  vi.stubGlobal('fetch', async (url: string | URL) => {
    // As the source would receive it.
    asked.push(new URL(url).pathname);
    return new Response('{}', { status: 404 });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const reads: Array<[string, (symbol: string) => Promise<unknown>]> = [
  ['a live signal', (symbol) => buildLiveSignal(symbol)],
  ['daily closes', (symbol) => readDailyCloses(symbol, '1y')],
  ["a year's days", (symbol) => readDayBars(symbol, '1mo')],
  ['six months of bars', (symbol) => fetchDailyBars(symbol)],
  ['dividends and splits', (symbol) => readHoldingActions([symbol])],
  ['a price', (symbol) => lookupMarketQuoteUncached(symbol)],
];

describe.each(reads)('%s', (_, read) => {
  it.each(['..', '.', '-'])('is not asked for %s', async (symbol) => {
    await read(symbol);
    expect(asked).toEqual([]);
  });

  it('is asked for a real ticker by its own name', async () => {
    await read('BRK-B');
    expect(asked[0]).toBe('/v8/finance/chart/BRK-B');
  });
});

it.each([['^GSPC', '%5EGSPC'], ['ES=F', 'ES%3DF'], ['DX-Y.NYB', 'DX-Y.NYB'], ['005930.KS', '005930.KS']])('%s, an index, a future or a listing abroad, is still asked for', async (symbol, sent) => {
  await fetchDailyBars(symbol);
  expect(asked).toEqual([`/v8/finance/chart/${sent}`]);
});
