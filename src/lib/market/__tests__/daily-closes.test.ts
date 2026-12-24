/** Daily closes for one ticker: read from the public chart, in the exchange's own days, kept for the next reader. */
import { describe, expect, it, vi } from 'vitest';
import { readDailyCloses } from '@/lib/market/daily-closes';

const at = (day: number, hour: number) => Date.UTC(2026, 11, day, hour, 30) / 1000;

function chart(timezone: string, stamps: number[], closes: Array<number | null>) {
  return { chart: { result: [{ meta: { exchangeTimezoneName: timezone }, timestamp: stamps, indicators: { quote: [{ close: closes }] } }] } };
}

/** The public chart's stand-in: it answers only for the chart's own address. */
const answers = (body: unknown, ok = true) =>
  vi.fn(async (input: string | URL | Request) => (ok && String(input).startsWith('https://query1.finance.yahoo.com/v8/finance/chart/') ? Response.json(body) : new Response('no', { status: 503 })));

describe('daily closes for a held ticker', () => {
  it('asks the public chart for the range, and dates each close by the exchange day', async () => {
    // 23:30 UTC on the 21st is already the 22nd in Sydney.
    const fetchImpl = answers(chart('Australia/Sydney', [at(21, 23), at(22, 23)], [41.123456, 42]));
    const series = await readDailyCloses('ONE.AX', '5y', fetchImpl);
    expect(series).toEqual({ dates: ['2026-12-22', '2026-12-23'], closes: [41.1235, 42] });
    expect(String(fetchImpl.mock.calls[0]![0])).toBe('https://query1.finance.yahoo.com/v8/finance/chart/ONE.AX?range=5y&interval=1d');
  });

  it('keeps a good read, so the next reader does not ask the source again', async () => {
    const fetchImpl = answers(chart('America/New_York', [at(21, 14), at(22, 14)], [100, 101]));
    await readDailyCloses('TWO', '1y', fetchImpl);
    expect(await readDailyCloses('TWO', '1y', fetchImpl)).toEqual({ dates: ['2026-12-21', '2026-12-22'], closes: [100, 101] });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    // A longer range is its own read.
    await readDailyCloses('TWO', '5y', fetchImpl);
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
