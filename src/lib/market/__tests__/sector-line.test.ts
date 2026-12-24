/** A sector's own daily line, and a stock divided by it. */
import { describe, expect, it, vi } from 'vitest';
import { readSectorLine, relativeStrength, SECTOR_LINES } from '@/lib/market/sector-line';
import { SECTOR_NAMES } from '@/lib/market/sectors';

const at = (day: number, hour: number) => Date.UTC(2026, 11, day, hour, 30) / 1000;
/** Well after every bar in these tests: 28 December, 12:00 UTC. */
const later = () => Date.UTC(2026, 11, 28, 12);

/** The public chart as it answers: a day with no trade is a null close. */
const chart = (zone: string, stamps: number[], closes: Array<number | null>) =>
  vi.fn(async (input: string | URL | Request) =>
    String(input).startsWith('https://query1.finance.yahoo.com/v8/finance/chart/')
      ? Response.json({ chart: { result: [{ meta: { exchangeTimezoneName: zone }, timestamp: stamps, indicators: { quote: [{ close: closes }] } }] } })
      : new Response('no', { status: 404 }));

describe('the line of the sector a stock is in', () => {
  it('reads the sector fund for a US stock', async () => {
    const fetchImpl = chart('America/New_York', [at(21, 14), at(22, 14)], [160, 166.81]);
    const line = await readSectorLine('NVDA', '1y', fetchImpl, later);
    expect(line).toMatchObject({ symbol: 'XLK', label: 'Technology sector fund (XLK)', dates: ['2026-12-21', '2026-12-22'], closes: [160, 166.81] });
    expect(String(fetchImpl.mock.calls[0]![0])).toBe('https://query1.finance.yahoo.com/v8/finance/chart/XLK?range=1y&interval=1d');
  });

  it('reads the ASX sector index for an ASX stock, dated by the Sydney day', async () => {
    // 23:30 UTC on the 21st is already the 22nd in Sydney.
    const fetchImpl = chart('Australia/Sydney', [at(21, 23), at(22, 23)], [36000, 36301]);
    const line = await readSectorLine('CSL.AX', '1y', fetchImpl, later);
    expect(line).toMatchObject({ symbol: '^AXHJ', label: 'ASX 200 health index', dates: ['2026-12-22', '2026-12-23'] });
    expect(String(fetchImpl.mock.calls[0]![0])).toContain('/chart/%5EAXHJ?');
  });

  it('gives nothing for a stock with no sector, without asking, and nothing when the line does not answer', async () => {
    const fetchImpl = chart('America/New_York', [], []);
    expect(await readSectorLine('NOTREAL', '1y', fetchImpl, later)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await readSectorLine('XOM', '1y', fetchImpl, later)).toBeNull();
  });

  it('has a different line for every sector in both countries', () => {
    expect(Object.keys(SECTOR_LINES).sort()).toEqual(Object.keys(SECTOR_NAMES).sort());
    const all = Object.values(SECTOR_LINES).flatMap(({ us, asx }) => [us, asx]);
    expect(new Set(all).size).toBe(22);
  });
});

describe('a stock divided by a line', () => {
  const dates = ['2026-12-18', '2026-12-21', '2026-12-22'];

  it('starts at 100 and rises when the stock does better, even while both fall', () => {
    expect(relativeStrength({ dates, closes: [100, 99, 95] }, { dates, closes: [50, 45, 40] })).toEqual([
      { date: '2026-12-18', value: 100 },
      { date: '2026-12-21', value: 110 },
      { date: '2026-12-22', value: 118.75 },
    ]);
  });

  it('uses only days both have, and starts again at 100 from the day asked for', () => {
    const line = { dates: ['2026-12-18', '2026-12-22'], closes: [50, 50] };
    expect(relativeStrength({ dates, closes: [100, 300, 110] }, line).map((point) => point.date)).toEqual(['2026-12-18', '2026-12-22']);
    expect(relativeStrength({ dates, closes: [100, 200, 220] }, { dates, closes: [50, 50, 50] }, '2026-12-19')).toEqual([
      { date: '2026-12-21', value: 100 },
      { date: '2026-12-22', value: 110 },
    ]);
  });

  it('leaves out a day still trading on either side', () => {
    const steady = { dates, closes: [50, 50, 50] };
    expect(relativeStrength({ dates, closes: [100, 100, 130], lastDayFinished: false }, steady)).toHaveLength(2);
    expect(relativeStrength({ dates, closes: [100, 100, 130] }, { ...steady, lastDayFinished: false })).toHaveLength(2);
    // Two prices for the day still open: neither is a close.
    const twice = { dates: [...dates, dates.at(-1)!], closes: [100, 100, 120, 130], lastDayFinished: false };
    expect(relativeStrength(twice, steady).map((point) => point.date)).toEqual(dates.slice(0, 2));
  });

  it('draws nothing from fewer than two shared days, or from a price of zero', () => {
    expect(relativeStrength({ dates, closes: [1, 2, 3] }, { dates: ['2026-12-22'], closes: [5] })).toEqual([]);
    expect(relativeStrength({ dates, closes: [0, 0, 3] }, { dates, closes: [5, 5, 5] })).toEqual([]);
  });
});
