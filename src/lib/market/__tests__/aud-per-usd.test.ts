import { deflateRawSync } from 'node:zlib';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => store.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => { store.set(key, value); return true; },
}));

import { rateOn, ratesSince, type DailyRates } from '../aud-per-usd';
import { latestOf, parseEuroRates, readAudPerUsd } from '../aud-per-usd-read';

/** Made-up rates in the bank's own layout: newest first, a comma at the end of each row, N/A where there is none. */
function table(days = 7_200, change: (rows: string[]) => string[] = (rows) => rows): string {
  const rows: string[] = [];
  for (let at = Date.parse('1999-01-04'); rows.length < days; at += 86_400_000) {
    const day = new Date(at);
    if (day.getUTCDay() % 6 !== 0) rows.push(`${day.toISOString().slice(0, 10)},1.2500,130.10,N/A,2.0000,1.5000,`);
  }
  return ['Date,USD,JPY,BGN,AUD,CAD,', ...change(rows).reverse(), ''].join('\n');
}

function zip(text: string): Buffer {
  const packed = deflateRawSync(Buffer.from(text, 'latin1'));
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  const entry = Buffer.alloc(46);
  entry.writeUInt32LE(0x02014b50, 0);
  entry.writeUInt16LE(8, 10);
  entry.writeUInt32LE(packed.length, 20);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt32LE(local.length + packed.length, 16);
  return Buffer.concat([local, packed, entry, end]);
}

describe('parseEuroRates', () => {
  it('gives Australian dollars for one US dollar, oldest first', () => {
    const { dates, audPerUsd } = parseEuroRates(table());
    expect(dates).toHaveLength(7_200);
    expect(dates.slice(0, 2)).toEqual(['1999-01-04', '1999-01-05']);
    expect(new Set(audPerUsd)).toEqual(new Set([1.6]));
  });
  it('finds each currency by its name, wherever the bank puts it', () => {
    const moved = table().split('\n').map((row) => { const [date, usd, yen, lev, aud, cad] = row.split(','); return [date, aud, lev, cad, yen, usd].join(','); }).join('\n');
    expect(new Set(parseEuroRates(moved).audPerUsd)).toEqual(new Set([1.6]));
  });
  it('leaves out a day without both rates, and never fills it in', () => {
    const { dates } = parseEuroRates(table(7_200, (rows) => rows.map((row, i) => (i === 9 ? row.replace('2.0000', 'N/A') : row))));
    expect(dates).toHaveLength(7_199);
    expect(dates).not.toContain('1999-01-15');
  });
  it.each([
    ['a missing currency', table().replace('AUD', 'AUX'), 'the columns have changed'],
    ['a page of words', '<html>Not found</html>', 'the columns have changed'],
    ['a short file', table(600), 'the history is cut off'],
    ['a file missing its oldest days', table(7_200, (rows) => rows.slice(5)), 'the history is cut off'],
    ['a day there twice', table(7_200, (rows) => [...rows, rows.at(-1)!]), 'a day is there twice'],
    ['a rate ten times too big', table(7_200, (rows) => rows.map((row, i) => (i === 9 ? row.replace('2.0000', '20.000') : row))), 'a rate could not be real'],
  ])('refuses %s', (_, text, why) => {
    expect(() => parseEuroRates(text)).toThrow(why);
  });
});

describe('rateOn', () => {
  // Christmas 2025: the bank published on Wednesday 24 December, then not until Monday the 29th.
  const rates: DailyRates = { dates: ['2025-12-23', '2025-12-24', '2025-12-29'], audPerUsd: [1.5, 1.51, 1.52], source: 'European Central Bank', readOn: '2025-12-30' };
  it('gives the rate of the day itself', () => {
    expect(rateOn(rates, '2025-12-24')).toEqual({ audPerUsd: 1.51, published: '2025-12-24' });
  });
  it('uses the last published rate on a day without one, and says which day that was', () => {
    expect(rateOn(rates, '2025-12-28')).toEqual({ audPerUsd: 1.51, published: '2025-12-24' });
  });
  it('never uses a later rate, or guesses one before the first', () => {
    expect(rateOn(rates, '2025-12-22')).toBeNull();
  });
  it('stops using the last rate once it is over a week old', () => {
    expect(rateOn(rates, '2026-01-05')?.audPerUsd).toBe(1.52);
    expect(rateOn(rates, '2026-01-06')).toBeNull();
  });
  it('gives the same answers from only the rates since a day', () => {
    const since = ratesSince(rates, '2025-12-27');
    expect(since.dates).toEqual(['2025-12-24', '2025-12-29']);
    for (const day of ['2025-12-27', '2025-12-29', '2025-12-31']) expect(rateOn(since, day)).toEqual(rateOn(rates, day));
    expect(ratesSince(rates, '2020-01-01')).toEqual(rates);
  });
});

describe('readAudPerUsd', () => {
  const answer = vi.fn();
  beforeEach(() => {
    store.clear();
    answer.mockReset();
    vi.stubGlobal('fetch', answer);
  });

  it('says where the rates came from and the Sydney day they were read', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-24T15:30:00Z') });
    try {
      answer.mockResolvedValue(new Response(new Uint8Array(zip(table()))));
      expect(await readAudPerUsd()).toMatchObject({ source: 'European Central Bank', readOn: '2026-12-25' });
    } finally {
      vi.useRealTimers();
    }
  });
  it('is null when the bank cannot be read, then leaves it alone for a while', async () => {
    answer.mockResolvedValue(new Response('busy', { status: 503 }));
    expect(await readAudPerUsd()).toBeNull();
    expect(await readAudPerUsd()).toBeNull();
    expect(answer).toHaveBeenCalledTimes(1);
  });
  it('is null when the answer is not the file', async () => {
    answer.mockResolvedValue(new Response('<html>Not found</html>'));
    expect(await readAudPerUsd()).toBeNull();
  });
});

describe('latestOf', () => {
  const some: DailyRates = { dates: ['2026-12-22', '2026-12-23'], audPerUsd: [1.49, 1.50004], source: 'European Central Bank', readOn: '2026-12-24' };

  it('is the last rate published, to four places, with the day it was published', () => {
    expect(latestOf(some, '2026-12-23')).toEqual({ rate: 1.5, session: '2026-12-23' });
    // Over a weekend and the holidays the last one stands, and still says its own day.
    expect(latestOf(some, '2026-12-28')).toEqual({ rate: 1.5, session: '2026-12-23' });
  });

  it('is nothing with no history, or once the last rate is over a week old', () => {
    expect(latestOf(null, '2026-12-23')).toBeNull();
    expect(latestOf(some, '2026-12-31')).toBeNull();
  });
});
