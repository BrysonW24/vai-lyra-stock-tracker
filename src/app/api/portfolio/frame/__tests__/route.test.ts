/** How long the index and fund figures are kept: never hours behind the shares they are set against. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));
// The bank's rates as the reader hands them on: one a day, the last on Wednesday 23 December.
const RATES = { dates: ['2020-06-01', '2021-01-04', '2026-12-22', '2026-12-23'], audPerUsd: [1.4, 1.3, 1.49, 1.5], source: 'European Central Bank', readOn: '2026-12-24' };
const rates: { value: typeof RATES | null } = { value: RATES };
vi.mock('@/lib/market/aud-per-usd-read', async (original) => ({ ...(await original<typeof import('@/lib/market/aud-per-usd-read')>()), readAudPerUsd: async () => rates.value }));

// New York on Wednesday 23 December 2026: 9:30am to 4:00pm is 14:30 to 21:00 UTC.
const session = { start: Date.UTC(2026, 11, 23, 14, 30) / 1000, end: Date.UTC(2026, 11, 23, 21, 0) / 1000 };
const bars = [Date.UTC(2026, 11, 21, 14, 30) / 1000, Date.UTC(2026, 11, 22, 14, 30) / 1000];
const chart = (stamps: number[], closes: number[]) => ({
  chart: { result: [{ meta: { exchangeTimezoneName: 'America/New_York', currentTradingPeriod: { regular: session } }, timestamp: stamps, indicators: { quote: [{ close: closes }], adjclose: [{ adjclose: closes }] } }] },
});

let body: unknown;
const source = vi.fn(async () => Response.json(body));
/** The route as the first reader finds it, with nothing kept. */
const route = async () => {
  vi.resetModules();
  return (await import('@/app/api/portfolio/frame/route')).GET;
};
const read = async (get: () => Promise<Response>) => (await get()).json();

beforeEach(() => {
  vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
  source.mockClear();
  vi.stubGlobal('fetch', source);
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('the index and the funds a return is set against', () => {
  it('are asked for again once the session opens, when they were read before it', async () => {
    const get = await route();
    // 9:00am in New York: the last bar is Tuesday's, and finished.
    vi.setSystemTime(new Date('2026-12-23T14:00:00Z'));
    body = chart(bars, [100, 101]);
    expect((await read(get)).indices.USD.dates.at(-1)).toBe('2026-12-22');
    vi.setSystemTime(new Date('2026-12-23T14:31:00Z'));
    body = chart([...bars, session.start], [100, 101, 103]);
    const open = await read(get);
    expect(open.indices.USD).toEqual({ dates: ['2026-12-21', '2026-12-22', '2026-12-23'], closes: [100, 101, 103] });
    expect(open.funds.USD.dates.at(-1)).toBe('2026-12-23');
  });

  it('are kept for minutes while the day trades, so the right date never carries an old figure for hours', async () => {
    const get = await route();
    vi.setSystemTime(new Date('2026-12-23T16:00:00Z'));
    body = chart([...bars, session.start], [100, 101, 103]);
    await read(get);
    const asked = source.mock.calls.length;
    vi.setSystemTime(new Date('2026-12-23T16:04:00Z'));
    await read(get);
    expect(source).toHaveBeenCalledTimes(asked);
    vi.setSystemTime(new Date('2026-12-23T16:10:00Z'));
    body = chart([...bars, session.start], [100, 101, 99]);
    const later = await read(get);
    expect(later.indices.USD.closes.at(-1)).toBe(99);
    expect(later.funds.USD.closes.at(-1)).toBe(99);
  });

  it('are kept for hours once the day is over and settled', async () => {
    const get = await route();
    vi.setSystemTime(new Date('2026-12-23T22:00:00Z'));
    body = chart([...bars, session.start], [100, 101, 103]);
    await read(get);
    const asked = source.mock.calls.length;
    vi.setSystemTime(new Date('2026-12-24T03:00:00Z'));
    await read(get);
    expect(source).toHaveBeenCalledTimes(asked);
  });
});

describe('the Australian dollar rate', () => {
  it("is the bank's last published rate with its day, and each day's rate from five years back, source named", async () => {
    rates.value = RATES;
    vi.setSystemTime(new Date('2026-12-23T22:00:00Z'));
    body = chart(bars, [100, 101]);
    const reply = await read(await route());
    expect(reply).toMatchObject({ audPerUsd: 1.5, rateSession: '2026-12-23' });
    // From the last rate on or before 1 January five years back, so that day has its answer too.
    expect(reply.rates).toEqual(RATES);
  });

  it('says there is no rate when the bank could not be read, and never fills one in', async () => {
    rates.value = null;
    vi.setSystemTime(new Date('2026-12-23T22:00:00Z'));
    body = chart(bars, [100, 101]);
    expect(await read(await route())).toMatchObject({ audPerUsd: null, rateSession: null, rates: null });
  });

  it('gives no rate for today once the last one is over a week old, and still sends the history', async () => {
    rates.value = RATES;
    vi.setSystemTime(new Date('2027-01-05T22:00:00Z'));
    body = chart(bars, [100, 101]);
    const reply = await read(await route());
    expect(reply).toMatchObject({ audPerUsd: null, rateSession: null });
    expect(reply.rates.dates).toEqual(['2021-01-04', '2026-12-22', '2026-12-23']);
  });
});
