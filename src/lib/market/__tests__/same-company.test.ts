/**
 * The app's own price read makes the hourly job's company check. The rule is held to contracts/same-company.json, as
 * the job's is (tests/test_ticker_health.py); then the read itself, with the source's answers stood in for.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import contract from '../../../../contracts/same-company.json';
import { demoDashboardData } from '@/lib/demo-data';
import { isTradingDayOn } from '@/lib/market-calendar';

const { admin, retired } = vi.hoisted(() => ({ admin: vi.fn(), retired: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: admin }));
vi.mock('@/lib/retired-symbols', () => ({ isRetired: retired }));

// Wed 23 Dec 2026, 21:30 UTC: both exchanges have finished their 23 December.
const NOW = Date.parse('2026-12-23T21:30:00Z');

/** The source's year for a ticker under `longName`, closing at 100, 101, 102 and on. */
function chart(symbol: string, names: { longName?: string; shortName?: string }) {
  const asx = symbol.endsWith('.AX');
  const days: string[] = [];
  for (let back = 90; back >= 0; back--) {
    const day = new Date(Date.parse('2026-12-23') - back * 86_400_000).toISOString().slice(0, 10);
    if (isTradingDayOn(day, asx ? 'ASX' : 'US')) days.push(day);
  }
  const stamps = days.map((day) => (asx ? Date.parse(`${day}T10:00:00Z`) / 1000 - 11 * 3600 : Date.parse(`${day}T14:30:00Z`) / 1000));
  const close = days.map((_, index) => 100 + index);
  const start = stamps.at(-1)!;
  return {
    last: close.at(-1)!,
    body: {
      chart: {
        result: [{
          timestamp: stamps,
          meta: {
            ...names,
            currency: asx ? 'AUD' : 'USD',
            exchangeTimezoneName: asx ? 'Australia/Sydney' : 'America/New_York',
            currentTradingPeriod: { regular: { start, end: start + (asx ? 6 : 6.5) * 3600 } },
          },
          indicators: { quote: [{ close, high: close.map((c) => c + 1), low: close.map((c) => c - 1), volume: close.map(() => 1_000) }] },
        }],
      },
    },
  };
}

function sourceAnswers(symbol: string, names: { longName?: string; shortName?: string }) {
  const { body, last } = chart(symbol, names);
  const fetched = vi.fn(async () => ({ ok: true, json: async () => body, headers: { get: () => null } }));
  vi.stubGlobal('fetch', fetched);
  return { fetched, last };
}

/** The saved names, as the database gives them. Returns a count of the reads. */
function saved(answer: { data: unknown; error: unknown }) {
  const read = vi.fn(async () => answer);
  admin.mockReturnValue({ from: () => ({ select: () => ({ limit: () => ({ abortSignal: read }) }) }) });
  return read;
}

const road = () => import('@/lib/live-signals');

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  admin.mockReset().mockReturnValue(null);
  retired.mockReset().mockResolvedValue(false);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the shared rule', () => {
  it.each(contract.cases)('$symbol: $why', async ({ symbol, ours, theirs, another }) => {
    const { isAnotherCompany } = await import('../same-company');
    expect(isAnotherCompany(symbol, ours, theirs)).toBe(another);
  });
});

describe('a ticker the source now gives another company', () => {
  it('has no price on any read of this road, and asks the source no more than before', async () => {
    const { fetched } = sourceAnswers('NVDA', { longName: 'Harbor Mining Limited' });
    const { buildLiveSignal, buildLiveSession, buildScoreHistory, buildStrongDays, recentCloses } = await road();
    expect(await buildLiveSignal('NVDA')).toBeNull();
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(await buildLiveSession('NVDA', NOW)).toBeNull();
    expect(await recentCloses('NVDA', 30, NOW)).toBeNull();
    expect(await buildScoreHistory('NVDA', 30, NOW)).toEqual([]);
    expect(await buildStrongDays('NVDA', 30, NOW)).toEqual([]);
  });

  it('is caught by the short name when there is no long one', async () => {
    sourceAnswers('NVDA', { shortName: 'Harbor Mining' });
    expect(await (await road()).buildLiveSignal('NVDA')).toBeNull();
  });

  it('keeps the last scan row as it was, and marks an example row as an example', async () => {
    sourceAnswers('NVDA', { longName: 'Harbor Mining Limited' });
    const row = { ...demoDashboardData.signals[0]!, symbol: 'NVDA', companyName: 'Nvidia' };
    const { applyLiveSignals } = await road();
    expect(await applyLiveSignals([row], 'db')).toEqual([row]);
    expect(await applyLiveSignals([row], 'demo')).toEqual([{ ...row, sample: true }]);
  });
});

describe('the right company is never refused', () => {
  it.each([
    ['NVDA', 'Nvidia', 'NVIDIA Corporation'],
    ['GOOGL', 'Alphabet Class A', 'Alphabet Inc.'],
    ['BRK-B', 'Berkshire Hathaway Class B', 'Berkshire Hathaway Inc. New'],
    ['P', 'Pure Storage', 'Everpure, Inc.'],
    ['CBA.AX', 'Commonwealth Bank', 'Commonwealth Bank of Australia'],
    ['WES.AX', 'WES.AX', 'Wesfarmers Limited'],
  ])('%s, saved as %s and called %s', async (symbol, ours, theirs) => {
    saved({ data: [{ symbol, company_name: ours }], error: null });
    const { last } = sourceAnswers(symbol, { longName: theirs });
    expect((await (await road()).recentCloses(symbol, 30, NOW))?.at(-1)).toEqual({ day: '2026-12-23', close: last });
  });

  it('when the source sends no name, or Lyra has none', async () => {
    const { buildLiveSignal } = await road();
    const unnamed = sourceAnswers('NVDA', {});
    expect((await buildLiveSignal('NVDA'))?.close).toBe(unnamed.last);
    const unknown = sourceAnswers('ZZZZ', { longName: 'Harbor Mining Limited' });
    expect((await buildLiveSignal('ZZZZ'))?.close).toBe(unknown.last);
  });
});

describe('the name Lyra checks against', () => {
  it('is the saved one, as in the hourly job, before the one in the app', async () => {
    saved({ data: [{ symbol: 'NVDA', company_name: 'Harbor Mining' }], error: null });
    const { last } = sourceAnswers('NVDA', { longName: 'Harbor Mining Limited' });
    expect((await (await road()).buildLiveSignal('NVDA'))?.close).toBe(last);
  });

  it('is the one in the app when the saved names cannot be read, which is tried again after a minute', async () => {
    const read = saved({ data: null, error: { message: 'down' } });
    sourceAnswers('NVDA', { longName: 'Harbor Mining Limited' });
    const { buildLiveSignal } = await road();
    expect(await buildLiveSignal('NVDA')).toBeNull();
    expect(await buildLiveSignal('NVDA')).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
    vi.setSystemTime(NOW + 61_000);
    await buildLiveSignal('NVDA');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('is read once an hour however many names a page asks for', async () => {
    const read = saved({ data: [{ symbol: 'NVDA', company_name: 'Nvidia' }], error: null });
    sourceAnswers('NVDA', { longName: 'NVIDIA Corporation' });
    const { buildLiveSignal } = await road();
    await Promise.all(Array.from({ length: 8 }, () => buildLiveSignal('NVDA')));
    vi.setSystemTime(NOW + 59 * 60_000);
    await buildLiveSignal('NVDA');
    expect(read).toHaveBeenCalledTimes(1);
  });
});

const askJournal = async (symbol: string) => {
  const { POST } = await import('@/app/api/trades/prices/route');
  const request = new NextRequest('http://localhost/api/trades/prices', { method: 'POST', body: JSON.stringify({ symbol }) });
  return (await (await POST(request)).json()) as { ok: boolean; series: { closes: number[] } | null };
};

/** Every other place the app reads a price from the source, as the newest price it gives, or null for none. */
const ROUTES: Array<[string, (symbol: string) => Promise<number | null>]> = [
  ['the trade journal', async (symbol) => (await askJournal(symbol)).series?.closes.at(-1) ?? null],
  ['a quote', async (symbol) => (await (await import('../quote')).lookupMarketQuoteUncached(symbol)).price],
  ['a line of closes', async (symbol) => (await (await import('../daily-closes')).readDailyCloses(symbol, '1y'))?.closes.at(-1) ?? null],
  ["a holding's day", async (symbol) => (await (await import('@/lib/world/fetch')).describeHolding(symbol, NOW))?.last ?? null],
  ['the daily bars', async (symbol) => {
    const read = await (await import('../day-bars')).readDayBars(symbol, '1mo');
    return read.status === 'read' ? read.days.at(-1)!.close : null;
  }],
];

describe.each(ROUTES)('%s', (_route, newest) => {
  it("gives no price when it is another company's, and asks the source once", async () => {
    const { fetched } = sourceAnswers('NVDA', { longName: 'Harbor Mining Limited' });
    expect(await newest('NVDA')).toBeNull();
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it('still prices a ticker Lyra holds no name for, whatever the source calls it', async () => {
    saved({ data: [{ symbol: 'NVDA', company_name: 'Nvidia' }], error: null });
    const { fetched, last } = sourceAnswers('ZZZZ', { longName: 'Harbor Mining Limited' });
    expect(await newest('ZZZZ')).toBe(last);
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it('prices an ASX share under its longer registered name', async () => {
    saved({ data: [{ symbol: 'CBA.AX', company_name: 'Commonwealth Bank' }], error: null });
    const { last } = sourceAnswers('CBA.AX', { longName: 'Commonwealth Bank of Australia' });
    expect(await newest('CBA.AX')).toBe(last);
  });
});

describe('a quote for a ticker that is another company now', () => {
  it('is told as no price found, never as a ticker that does not exist', async () => {
    sourceAnswers('NVDA', { longName: 'Harbor Mining Limited' });
    const quote = await (await import('../quote')).lookupMarketQuote('NVDA');
    expect(quote).toMatchObject({ valid: false, symbol: 'NVDA', name: null, price: null, error: 'No dated market price found for NVDA.' });
    expect(quote).not.toHaveProperty('notFound');
  });

  it('is refused on the longer read too, when the first did not come back', async () => {
    const { fetched } = sourceAnswers('NVDA', { longName: 'Harbor Mining Limited' });
    fetched.mockRejectedValueOnce(new Error('timed out'));
    expect((await (await import('../quote')).lookupMarketQuoteUncached('NVDA')).price).toBeNull();
    expect(fetched).toHaveBeenCalledTimes(2);
  });
});

it('the trade journal never asks about a retired ticker', async () => {
  retired.mockResolvedValue(true);
  const { fetched } = sourceAnswers('QRVO', { longName: 'Qorvo, Inc.' });
  expect(await askJournal('QRVO')).toEqual({ ok: true, series: null });
  expect(fetched).not.toHaveBeenCalled();
});

it('an index has no company, so no name is looked up for it', async () => {
  const read = saved({ data: [], error: null });
  const { last } = sourceAnswers('^GSPC', { longName: 'S&P 500' });
  expect((await (await import('../daily-closes')).readDailyCloses('^GSPC', '5y'))?.closes.at(-1)).toBe(last);
  expect(read).not.toHaveBeenCalled();
});

describe('dividends and splits', () => {
  const at = (day: string) => Date.parse(`${day}T14:30:00Z`) / 1000;
  /** The source's dividends and a 10-for-1 split for the company called `longName`, beside `kept` saved dividends. */
  function answers(longName: string, kept: unknown[]) {
    const meta = { longName, currency: 'USD', exchangeTimezoneName: 'America/New_York' };
    const events = {
      dividends: { d: { date: at('2026-09-10'), amount: 0.3 } },
      splits: { s: { date: at('2024-06-10'), numerator: 10, denominator: 1 } },
    };
    const daily = { meta, timestamp: [at('2024-06-07')], indicators: { quote: [{ close: [120] }] } };
    return vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/rest/v1/')) return new Response(JSON.stringify(kept));
      return new Response(JSON.stringify({ chart: { result: [url.includes('interval=1d') ? daily : { meta, events }] } }));
    });
  }
  const KEPT = [{ ex_date: '2026-06-11', amount: 0.25, currency: 'USD', read_at: '2026-12-22T22:00:00Z' }];
  const read = async (symbol: string, fetched: typeof fetch) => (await (await import('../corporate-actions')).readHoldingActions([symbol], NOW, fetched))[symbol];

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.example.test');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key');
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([['with dividends saved', KEPT], ['with none saved', []]])("are not given when they are another company's, %s", async (_when, kept) => {
    const fetched = answers('Harbor Mining Limited', kept);
    // Null is the answer every screen already words as "data unavailable", and a holding as "split not checked".
    expect(await read('NVDA', fetched)).toBeNull();
    expect(fetched.mock.calls.filter(([url]) => String(url).includes('finance.yahoo.com'))).toHaveLength(1);
    // A refusal is not kept: the right company's answer is used as soon as it comes.
    expect((await read('NVDA', answers('NVIDIA Corporation', kept)))?.splits).toHaveLength(1);
  });

  it.each([
    ['CBA.AX', 'Commonwealth Bank', 'Commonwealth Bank of Australia'],
    ['P', 'Pure Storage', 'Everpure, Inc.'],
    ['ZZZZ', null, 'Harbor Mining Limited'],
    ['NVDA', 'Nvidia', ''],
  ])('keep a real split for %s, saved as %s and called "%s"', async (symbol, ours, theirs) => {
    saved({ data: [{ symbol, company_name: ours }], error: null });
    const actions = await read(symbol, answers(theirs, KEPT));
    expect(actions?.splits).toEqual([{ date: '2024-06-10', factor: 10, label: '10-for-1' }]);
    expect(actions?.dividends).toEqual([{ exDate: '2026-06-11', amount: 0.25 }]);
    expect(actions?.closes).toEqual({ '2024-06-07': 120 });
  });
});
