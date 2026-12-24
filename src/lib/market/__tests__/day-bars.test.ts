/** Each day's open, high, low, close and shares traded: the source's own figures, or said to be missing. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCacheForTests } from '@/lib/cache';
import { readDayBars, type DayBarsRead } from '@/lib/market/day-bars';

vi.mock('@/lib/retired-symbols', () => ({ isRetired: async (symbol: string) => symbol === 'GONE' }));

type Row = [time: number, open: number | null, high: number | null, low: number | null, close: number | null, volume: number | null];

/** One answer in the shape the public chart sends: columns side by side, and what it says of the name in `meta`. */
function chart(rows: Row[], meta: Record<string, unknown> = {}) {
  const column = (i: number) => rows.map((row) => row[i]);
  return {
    chart: {
      result: [
        {
          meta: { currency: 'USD', instrumentType: 'EQUITY', exchangeTimezoneName: 'America/New_York', ...meta },
          timestamp: column(0),
          indicators: { quote: [{ open: column(1), high: column(2), low: column(3), close: column(4), volume: column(5) }] },
        },
      ],
      error: null,
    },
  };
}

const answers = (body: unknown, status = 200) => vi.fn(async (input: string | URL | Request) => (String(input) ? Response.json(body, { status }) : Response.error()));
const utc = (iso: string) => Date.parse(iso) / 1000;
/** New York opens at 9:30am, 14:30 UTC in winter. */
const ny = (date: string) => utc(`${date}T14:30:00Z`);
const later = () => Date.parse('2026-12-28T12:00:00Z');

function days(read: DayBarsRead) {
  if (read.status !== 'read') throw new Error(`expected days, got ${read.status}`);
  return read;
}

beforeEach(() => resetCacheForTests());

describe('a year of days for one ticker', () => {
  it('gives each day the five figures the source sent, and asks for daily bars', async () => {
    const source = answers(chart([[ny('2026-12-21'), 177.361234, 183.95, 176.15, 182.41, 299_000_000], [ny('2026-12-22'), 182, 184, 180.5, 181, 210_000_000]], { firstTradeDate: utc('1999-01-22T14:30:00Z') }));
    expect(await readDayBars('nvda', '1mo', source, later)).toEqual({
      status: 'read',
      from: '2026-11-22',
      currency: 'USD',
      firstTraded: '1999-01-22',
      lastDayFinished: true,
      daysWithoutRange: 0,
      days: [
        { date: '2026-12-21', close: 182.41, range: { open: 177.3612, high: 183.95, low: 176.15 }, sharesTraded: 299_000_000 },
        { date: '2026-12-22', close: 181, range: { open: 182, high: 184, low: 180.5 }, sharesTraded: 210_000_000 },
      ],
    });
    expect(String(source.mock.calls[0]![0])).toBe('https://query1.finance.yahoo.com/v8/finance/chart/NVDA?range=1y&interval=1d');
  });

  it('cuts one, three and twelve months from one read, counted back from the last day', async () => {
    const dates = ['2025-12-24', '2026-09-22', '2026-09-23', '2026-11-20', '2026-11-23', '2026-12-23'];
    const source = answers(chart(dates.map((date): Row => [ny(date), 10, 11, 9, 10, 5])));
    const seen = async (period: '1mo' | '3mo' | '1y') => days(await readDayBars('NVDA', period, source, later));
    expect((await seen('1mo')).days.map((day) => day.date)).toEqual(['2026-11-23', '2026-12-23']);
    expect((await seen('3mo')).days.map((day) => day.date)).toEqual(['2026-09-23', '2026-11-20', '2026-11-23', '2026-12-23']);
    expect((await seen('1y')).days).toHaveLength(6);
    expect((await seen('1y')).from).toBe('2025-12-23');
    expect(source).toHaveBeenCalledTimes(1);
  });

  it('counts a month back from the 31st to the last day of a shorter month', async () => {
    const source = answers(chart([[ny('2026-02-27'), 10, 11, 9, 10, 5], [ny('2026-03-31'), 10, 11, 9, 10, 5]]));
    expect(days(await readDayBars('NVDA', '1mo', source, later)).from).toBe('2026-02-28');
  });

  it('a new listing has the days it has, and the day it began', async () => {
    const source = answers(chart([[ny('2026-12-22'), 10, 11, 9, 10, 5]], { firstTradeDate: ny('2026-12-22') }));
    const read = days(await readDayBars('NEWCO', '3mo', source, later));
    expect(read.days).toHaveLength(1);
    expect(read.firstTraded).toBe('2026-12-22');
    expect(read.from).toBe('2026-09-22');
  });
});

describe('a figure that did not come is never made up', () => {
  it('a day with only a close keeps it, has no range, and is counted', async () => {
    const read = days(await readDayBars('CSL.AX', '1mo', answers(chart([[ny('2026-12-21'), null, null, null, 241.1, null], [ny('2026-12-22'), 240, 243, null, 242, 900]])), later));
    expect(read.days.map((day) => [day.close, day.range, day.sharesTraded])).toEqual([[241.1, null, null], [242, null, 900]]);
    expect(read.daysWithoutRange).toBe(2);
  });

  it('a high under the close, or a low over the open, is not drawn as a range', async () => {
    // The Australian dollar on 23 February 2026, as the source sends it: it closed above its own high.
    const read = days(await readDayBars('AUDUSD=X', '1mo', answers(chart([[ny('2026-12-21'), 0.71078, 0.71079, 0.70499, 0.71114, 0], [ny('2026-12-22'), 0.7, 0.72, 0.705, 0.71, 0]], { instrumentType: 'CURRENCY' })), later));
    expect(read.days.map((day) => day.range)).toEqual([null, null]);
    expect(read.days.map((day) => day.close)).toEqual([0.71114, 0.71]);
  });

  it('leaves out a day with no price at all, such as a holiday the source lists', async () => {
    const read = days(await readDayBars('NVDA', '1mo', answers(chart([[ny('2026-12-18'), 10, 11, 9, 10, 5], [ny('2026-12-21'), null, null, null, null, null], [ny('2026-12-22'), 10, 11, 9, 10, 5]])), later));
    expect(read.days.map((day) => day.date)).toEqual(['2026-12-18', '2026-12-22']);
  });

  it.each([
    ['EQUITY', [0, 500]],
    ['ETF', [0, 500]],
    ['INDEX', [null, null]],
    ['CURRENCY', [null, null]],
    ['FUTURE', [null, null]],
    ['CRYPTOCURRENCY', [null, null]],
  ])('counts shares traded only where shares trade: %s', async (instrumentType, expected) => {
    const read = days(await readDayBars('ABC', '1mo', answers(chart([[ny('2026-12-21'), 10, 11, 9, 10, 0], [ny('2026-12-22'), 10, 11, 9, 10, 500]], { instrumentType })), later));
    expect(read.days.map((day) => day.sharesTraded)).toEqual(expected);
  });

  it('a very small price keeps its figures and never becomes 0', async () => {
    const read = days(await readDayBars('SHIB-USD', '1mo', answers(chart([[ny('2026-12-22'), 0.0000081234567, 0.0000083, 0.0000079, 0.000008, 9]], { instrumentType: 'CRYPTOCURRENCY' })), later));
    expect(read.days[0]).toMatchObject({ close: 0.000008, range: { open: 0.000008123457, high: 0.0000083, low: 0.0000079 } });
  });

  it('says unknown for a price in pence, never dollars', async () => {
    expect(days(await readDayBars('BP.L', '1mo', answers(chart([[ny('2026-12-22'), 430, 440, 428, 435, 5]], { currency: 'GBp' })), later)).currency).toBe('unknown');
  });
});

describe('the day that is still trading, or has only just shut', () => {
  // CSL on Thursday 24 December 2026, as the source sent it that evening: a half day, 10:00am to 4:12pm Sydney by its clock.
  const open = 1_798_066_800;
  const asx = { currency: 'AUD', exchangeTimezoneName: 'Australia/Sydney', currentTradingPeriod: { regular: { start: open, end: 1_798_089_120 } } };
  const wednesday: Row = [1_797_980_400, 197, 199.58, 196.99, 199.09, 721_787];
  const unwritten: Row = [open, 200, 200.5, 198.85, null, 302_137];

  it('a day sent twice, first without its close, is one day with the later figures', async () => {
    const read = days(await readDayBars('CSL.AX', '1mo', answers(chart([wednesday, unwritten, [1_798_082_182, 200, 200.5, 198.85, 199.85, 302_137]], asx)), later));
    expect(read.days).toEqual([
      { date: '2026-12-23', close: 199.09, range: { open: 197, high: 199.58, low: 196.99 }, sharesTraded: 721_787 },
      { date: '2026-12-24', close: 199.85, range: { open: 200, high: 200.5, low: 198.85 }, sharesTraded: 302_137 },
    ]);
  });

  it('a day sent once without its close takes the latest trade of that day', async () => {
    const read = days(await readDayBars('CSL.AX', '1mo', answers(chart([wednesday, unwritten], { ...asx, regularMarketPrice: 199.85, regularMarketTime: 1_798_082_182 })), later));
    expect(read.days.at(-1)).toEqual({ date: '2026-12-24', close: 199.85, range: { open: 200, high: 200.5, low: 198.85 }, sharesTraded: 302_137 });
  });

  it('a trade from an earlier day never becomes a later day\'s close', async () => {
    const read = days(await readDayBars('CSL.AX', '1mo', answers(chart([wednesday, unwritten], { ...asx, regularMarketPrice: 199.09, regularMarketTime: 1_797_990_000 })), later));
    expect(read.days.map((day) => day.date)).toEqual(['2026-12-23']);
  });

  it('a day whose bar has not come has its latest price and no range', async () => {
    const read = days(await readDayBars('CSL.AX', '1mo', answers(chart([wednesday], { ...asx, regularMarketPrice: 199.85, regularMarketTime: 1_798_082_182 })), later));
    expect(read.days.at(-1)).toEqual({ date: '2026-12-24', close: 199.85, range: null, sharesTraded: null });
    expect(read.daysWithoutRange).toBe(1);
  });

  it('says the last day is not finished until it has settled', async () => {
    const source = answers(chart([wednesday, [open, 200, 200.5, 198.85, 199.85, 302_137]], asx));
    const at = (iso: string) => () => Date.parse(iso);
    expect(days(await readDayBars('CSL.AX', '1mo', source, at('2026-12-24T01:00:00Z'))).lastDayFinished).toBe(false);
    resetCacheForTests();
    expect(days(await readDayBars('CSL.AX', '1mo', source, at('2026-12-24T09:00:00Z'))).lastDayFinished).toBe(true);
  });
});

describe('nothing to give', () => {
  it('a name the source does not have is none', async () => {
    const missing = { chart: { result: null, error: { code: 'Not Found', description: 'No data found, symbol may be delisted' } } };
    expect(await readDayBars('ZZZZQQ', '1mo', answers(missing, 404), later)).toEqual({ status: 'none' });
  });

  it('a name the source has with no priced day is none', async () => {
    expect(await readDayBars('ABC', '1mo', answers(chart([])), later)).toEqual({ status: 'none' });
  });

  it('a name Lyra no longer covers, or that is not a ticker, is none and the source is not asked', async () => {
    const source = answers(chart([]));
    expect(await readDayBars('GONE', '1mo', source, later)).toEqual({ status: 'none' });
    expect(await readDayBars('../quote', '1mo', source, later)).toEqual({ status: 'none' });
    expect(source).not.toHaveBeenCalled();
  });

  it('a refusal, a broken answer or no answer is unread, is not kept, and is asked again', async () => {
    expect(await readDayBars('NVDA', '1mo', answers({}, 429), later)).toEqual({ status: 'unread' });
    expect(await readDayBars('NVDA', '1mo', answers({}), later)).toEqual({ status: 'unread' });
    const silent = vi.fn(async (input: string | URL | Request): Promise<Response> => {
      throw new Error(`no answer from ${String(input)}`);
    });
    expect(await readDayBars('NVDA', '1mo', silent, later)).toEqual({ status: 'unread' });
    const good = answers(chart([[ny('2026-12-22'), 10, 11, 9, 10, 5]]));
    expect((await readDayBars('NVDA', '1mo', good, later)).status).toBe('read');
  });
});
