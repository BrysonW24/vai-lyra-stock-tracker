/** Daily closes for one ticker: read from the public chart, in the exchange's own days, kept for the next reader. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readDailyCloses } from '@/lib/market/daily-closes';

const at = (day: number, hour: number) => Date.UTC(2026, 11, day, hour, 30) / 1000;

function chart(timezone: string, stamps: number[], closes: Array<number | null>, session?: { start: number; end: number }) {
  const meta = { exchangeTimezoneName: timezone, ...(session ? { currentTradingPeriod: { regular: session } } : {}) };
  return { chart: { result: [{ meta, timestamp: stamps, indicators: { quote: [{ close: closes }] } }] } };
}

/** The clock a read is made at: an absolute UTC instant on a day of December 2026. */
const clock = (day: number, hour: number, minute = 0) => () => Date.UTC(2026, 11, day, hour, minute);
/** Well after every bar in these tests: 28 December, 12:00 UTC. */
const later = clock(28, 12);

/** The public chart's stand-in: it answers only for the chart's own address. */
const answers = (body: unknown, ok = true) =>
  vi.fn(async (input: string | URL | Request) => (ok && String(input).startsWith('https://query1.finance.yahoo.com/v8/finance/chart/') ? Response.json(body) : new Response('no', { status: 503 })));

describe('daily closes for a held ticker', () => {
  it('asks the public chart for the range, and dates each close by the exchange day', async () => {
    // 23:30 UTC on the 21st is already the 22nd in Sydney.
    const fetchImpl = answers(chart('Australia/Sydney', [at(21, 23), at(22, 23)], [41.123456, 42]));
    const series = await readDailyCloses('ONE.AX', '5y', fetchImpl, later);
    expect(series).toEqual({ dates: ['2026-12-22', '2026-12-23'], closes: [41.1235, 42], lastDayFinished: true });
    expect(String(fetchImpl.mock.calls[0]![0])).toBe('https://query1.finance.yahoo.com/v8/finance/chart/ONE.AX?range=5y&interval=1d');
  });

  it('keeps a good read, so the next reader does not ask the source again', async () => {
    const fetchImpl = answers(chart('America/New_York', [at(21, 14), at(22, 14)], [100, 101]));
    await readDailyCloses('TWO', '1y', fetchImpl, later);
    expect(await readDailyCloses('TWO', '1y', fetchImpl, later)).toEqual({ dates: ['2026-12-21', '2026-12-22'], closes: [100, 101], lastDayFinished: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    // A longer range is its own read.
    await readDailyCloses('TWO', '5y', fetchImpl, later);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('gives nothing for under two closes, a refusal or a failure, and tries again next time', async () => {
    const one = answers(chart('America/New_York', [at(21, 14)], [100]));
    expect(await readDailyCloses('THREE', '1y', one)).toBeNull();
    const refused = answers(null, false);
    expect(await readDailyCloses('THREE', '1y', refused)).toBeNull();
    const broken = vi.fn(async (input: string | URL | Request): Promise<Response> => {
      throw new Error(`no network for ${String(input)}`);
    });
    expect(await readDailyCloses('THREE', '1y', broken)).toBeNull();
    const good = answers(chart('America/New_York', [at(21, 14), at(22, 14)], [100, 101]));
    expect((await readDailyCloses('THREE', '1y', good))?.closes).toEqual([100, 101]);
  });
});

describe('a day that is still trading', () => {
  // The ASX on Thursday 24 December 2026: 10:00am to 4:00pm Sydney is 23:00 UTC on the 23rd to 05:00 UTC on the 24th.
  const asx = { start: Date.UTC(2026, 11, 23, 23, 0) / 1000, end: Date.UTC(2026, 11, 24, 5, 0) / 1000 };
  // Wednesday's bar, then Thursday's, stamped at Thursday's open.
  const stamps = [Date.UTC(2026, 11, 22, 23, 0) / 1000, asx.start];

  afterEach(() => vi.useRealTimers());

  it('is not called a close while its session is open, and is asked for again within minutes', async () => {
    // Only the date is faked, so the cache's own clock moves with the test and the request's timeout does not hang.
    vi.useFakeTimers({ toFake: ['Date'] });
    // 3:00pm Sydney on the 24th is 04:00 UTC: an hour before the bell.
    vi.setSystemTime(new Date('2026-12-24T04:00:00Z'));
    const trading = answers(chart('Australia/Sydney', stamps, [50, 51.2], asx));
    const read = await readDailyCloses('OPEN.AX', '1y', trading);
    expect(read).toEqual({ dates: ['2026-12-23', '2026-12-24'], closes: [50, 51.2], lastDayFinished: false });
    // Four minutes on it is the same answer; ten minutes on the source is asked again.
    vi.setSystemTime(new Date('2026-12-24T04:04:00Z'));
    await readDailyCloses('OPEN.AX', '1y', trading);
    expect(trading).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date('2026-12-24T04:10:00Z'));
    await readDailyCloses('OPEN.AX', '1y', trading);
    expect(trading).toHaveBeenCalledTimes(2);
  });

  it('is still not a close in the half hour after the bell, while the closing auction and the day\'s bar settle', async () => {
    const settling = answers(chart('Australia/Sydney', stamps, [50, 51.2], asx));
    // 4:10pm Sydney.
    expect((await readDailyCloses('BELL.AX', '1y', settling, clock(24, 5, 10)))?.lastDayFinished).toBe(false);
  });

  it('is a close once its session has ended and settled, and is then kept for hours', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 5:00pm Sydney on the 24th is 06:00 UTC.
    vi.setSystemTime(new Date('2026-12-24T06:00:00Z'));
    const shut = answers(chart('Australia/Sydney', stamps, [50, 51.5], asx));
    expect((await readDailyCloses('SHUT.AX', '1y', shut))?.lastDayFinished).toBe(true);
    vi.setSystemTime(new Date('2026-12-24T09:00:00Z'));
    expect((await readDailyCloses('SHUT.AX', '1y', shut))?.closes).toEqual([50, 51.5]);
    expect(shut).toHaveBeenCalledTimes(1);
  });

  it('calls the last bar a close when today\'s session has not started: the bar is the day before\'s', async () => {
    // 9:00am Sydney on the 24th, an hour before the open. The last bar is Wednesday's.
    const before = answers(chart('Australia/Sydney', [Date.UTC(2026, 11, 21, 23, 0) / 1000, stamps[0]!], [49, 50], asx));
    expect((await readDailyCloses('EARLY.AX', '1y', before, clock(23, 22)))?.lastDayFinished).toBe(true);
  });

  it('takes a bar dated today on the exchange\'s clock as still open when the source gives no session times', async () => {
    const bare = chart('America/New_York', [Date.UTC(2026, 11, 22, 14, 30) / 1000, Date.UTC(2026, 11, 23, 14, 30) / 1000], [100, 101]);
    // 1:00pm New York on the 23rd is 18:00 UTC: the same exchange day as the last bar.
    expect((await readDailyCloses('BARE1', '1y', answers(bare), clock(23, 18)))?.lastDayFinished).toBe(false);
    // 03:00 UTC on the 24th is still 10:00pm on the 23rd in New York, so a UTC date alone would get this wrong.
    expect((await readDailyCloses('BARE2', '1y', answers(bare), clock(24, 3)))?.lastDayFinished).toBe(false);
    // 9:00am New York on the 24th: the 23rd is over.
    expect((await readDailyCloses('BARE3', '1y', answers(bare), clock(24, 14)))?.lastDayFinished).toBe(true);
  });
});
