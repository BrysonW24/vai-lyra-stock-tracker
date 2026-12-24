import 'server-only';
import { unstable_cache } from 'next/cache';
import { z } from 'zod';
import { cacheGet, cacheSet } from '@/lib/cache';
import type { PriceHistory } from '@/lib/goal-range';
import { PAST_PRICES, PAST_PRICES_FIRST_MONTH, PAST_PRICES_READ_ON } from './us-prices-past';

/**
 * US consumer prices by month since June 1926: the months kept in this repo, then any published since, read
 * from the Bureau of Labor Statistics' public data service. It needs no key and allows 25 reads a day.
 * Show PRICES_CREDIT and the day it was read wherever these are used.
 */
const SERVICE = 'https://api.bls.gov/publicAPI/v1/timeseries/data/';
const SERIES = 'CUUR0000SA0';
const READ_EVERY_SECONDS = 7 * 86_400;
const REST_SECONDS = 6 * 3600;
const RESTING = 'us-prices:resting';
/** The service gives ten years at most in one read. */
const MOST_YEARS = 10;

const Answer = z.object({
  status: z.literal('REQUEST_SUCCEEDED'),
  Results: z.object({
    series: z.array(z.object({ seriesID: z.string(), data: z.array(z.object({ year: z.string(), period: z.string(), value: z.string() })) })).min(1),
  }),
});

const numberOf = (year: number, month: number) => year * 12 + month - 1;
const FIRST = numberOf(Number(PAST_PRICES_FIRST_MONTH.slice(0, 4)), Number(PAST_PRICES_FIRST_MONTH.slice(5)));

/**
 * Levels with each unpublished month filled in on an even rise between the months either side. Months missing at
 * the end are left off. Throws when two or more are missing together: that much is not ours to fill in.
 */
export function fillGaps(levels: readonly (number | null)[]): number[] {
  let end = levels.length;
  while (end > 0 && levels[end - 1] === null) end -= 1;
  const known = levels.slice(0, end);
  return known.map((level, i) => {
    if (level !== null) return level;
    const [before, after] = [known[i - 1], known[i + 1]];
    if (!before || !after) throw new Error('two months of prices are missing together');
    return Math.sqrt(before * after);
  });
}

/**
 * The kept months with newly published ones put after them. The months both hold must agree, so a change of
 * base year or of series is refused and never joined on as a sudden rise or fall in prices.
 */
export function joinPrices(past: readonly (number | null)[], answer: unknown): (number | null)[] {
  const { series } = Answer.parse(answer).Results;
  if (series[0]!.seriesID !== SERIES) throw new Error('not the series asked for');
  const joined = [...past];
  let agreed = 0;
  const rows = series[0]!.data
    .filter(({ period }) => /^M(0[1-9]|1[0-2])$/.test(period))
    .map(({ year, period, value }) => ({ at: numberOf(Number(year), Number(period.slice(1))) - FIRST, level: Number(value) > 0 ? Number(value) : null }))
    .sort((a, b) => a.at - b.at);
  for (const { at, level } of rows) {
    if (at < past.length) {
      const kept = past[at];
      if (!kept || level === null) continue;
      if (Math.abs(level / kept - 1) > 0.005) throw new Error('the price index has changed its base');
      agreed += 1;
    } else {
      if (at !== joined.length) throw new Error('a month of prices is missing from the answer');
      joined.push(level);
    }
  }
  if (agreed === 0) throw new Error('nothing to check the new prices against');
  return joined;
}

async function readNew(): Promise<PriceHistory> {
  if (await cacheGet<boolean>(RESTING)) throw new Error('resting after a failed read');
  try {
    const now = new Date();
    const lastKept = Math.floor((FIRST + PAST_PRICES.length - 1) / 12);
    const res = await fetch(SERVICE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seriesid: [SERIES], startyear: String(lastKept), endyear: String(Math.min(now.getUTCFullYear(), lastKept + MOST_YEARS - 1)) }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`the Bureau answered ${res.status}`);
    return { firstMonth: PAST_PRICES_FIRST_MONTH, levels: fillGaps(joinPrices(PAST_PRICES, await res.json())), readOn: now.toISOString().slice(0, 10) };
  } catch (error) {
    await cacheSet(RESTING, true, REST_SECONDS);
    throw error;
  }
}

/** A failed read throws, so it is never kept, and the last good copy goes on being served in its place. */
const kept = unstable_cache(readNew, ['us-prices-v1'], { revalidate: READ_EVERY_SECONDS });

/** Never fails: with no good read yet, it is the months kept in this repo. */
export async function readUsPrices(): Promise<PriceHistory> {
  try {
    return await kept();
  } catch {
    return { firstMonth: PAST_PRICES_FIRST_MONTH, levels: fillGaps(PAST_PRICES), readOn: PAST_PRICES_READ_ON };
  }
}
