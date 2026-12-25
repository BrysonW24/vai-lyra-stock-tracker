import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canReadAsxFeed, readAsxActions, readAsxDirectory, readAsxFundamentals, readAsxQuote } from '../eodhd-asx';

const { user, reserve, memo } = vi.hoisted(() => ({
  user: vi.fn(), reserve: vi.fn(), memo: new Map<string, unknown>(),
}));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => ({ auth: { getUser: user } }) }));
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => memo.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => { memo.set(key, value); },
  upstashCommand: reserve,
}));

const now = new Date('2026-12-11T10:00:00Z');
const fetcher = vi.fn<typeof fetch>();
const respond = (payload: unknown) => new Response(JSON.stringify(payload));
const directory = [{ Code: 'BHP', Name: 'BHP Group', Currency: 'AUD' }];

beforeEach(() => {
  memo.clear();
  vi.stubEnv('ENABLE_EODHD_ASX', 'true');
  vi.stubEnv('EODHD_API_KEY', 'fixture-key');
  vi.stubEnv('EODHD_ASX_FUNDAMENTALS', 'false');
  vi.stubEnv('EODHD_ASX_FULL_HISTORY', 'false');
  user.mockResolvedValue({ data: { user: { id: 'fixture-user' } } });
  reserve.mockReset().mockResolvedValue(1);
  fetcher.mockReset();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('ASX market data', () => {
  it('requires a signed-in user for the enabled feed', async () => {
    user.mockResolvedValueOnce({ data: { user: null } });
    expect(await canReadAsxFeed()).toBe(false);
    expect(await canReadAsxFeed()).toBe(true);
    vi.stubEnv('ENABLE_EODHD_ASX', 'false');
    expect(await canReadAsxFeed()).toBe(false);
    expect(await readAsxDirectory()).toEqual([]);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('shares the directory and raw close across repeated reads without spending more calls', async () => {
    fetcher.mockResolvedValueOnce(respond([...directory, { Code: 'USD', Name: 'Wrong currency', Currency: 'USD' }]));
    fetcher.mockResolvedValueOnce(respond([
      { date: '2026-12-10', close: 41.20 },
      { date: '2026-12-12', close: 99 },
      { date: '2026-12-11', close: 41.75, adjusted_close: 39.40 },
    ]));
    expect(await readAsxQuote('BHP.AX', now)).toMatchObject({
      name: 'BHP Group', symbol: 'BHP.AX', currency: 'AUD', price: 41.75, sessionDate: '2026-12-11',
      source: 'EODHD · ASX',
    });
    await readAsxQuote('BHP.AX', now);
    expect(await readAsxQuote('MADEUP.AX', now)).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
      '/api/exchange-symbol-list/AU', '/api/eod/BHP.AU',
    ]);
    expect(reserve.mock.calls.map(([args]) => args.at(-2))).toEqual([1, 1]);
  });

  it.each([
    ['2026-12-16', '2026-12-15', '2026-12-14', '07'],
    ['2026-07-15', '2026-07-14', '2026-07-13', '08'],
  ])('refreshes a daytime close at 6 pm Sydney on %s and reuses the evening price', async (date, prior, before, utcHour) => {
    fetcher.mockResolvedValueOnce(respond(directory))
      .mockResolvedValueOnce(respond([{ date: before, close: 39 }, { date: prior, close: 40 }]))
      .mockResolvedValueOnce(respond([{ date: prior, close: 40 }, { date, close: 41 }]));
    const six = new Date(`${date}T${utcHour}:00:00Z`);
    expect((await readAsxQuote('BHP.AX', new Date(+six - 60000)))?.sessionDate).toBe(prior);
    expect((await readAsxQuote('BHP.AX', six))?.sessionDate).toBe(date);
    expect((await readAsxQuote('BHP.AX', new Date(+six + 3600000)))?.sessionDate).toBe(date);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('gives no one-day move from two closes with a session missing between them', async () => {
    // Friday evening expects 11 Dec against 10 Dec. Wednesday's close is not the session before.
    fetcher.mockResolvedValueOnce(respond(directory))
      .mockResolvedValueOnce(respond([{ date: '2026-12-09', close: 40.9 }, { date: '2026-12-11', close: 41.75 }]));
    expect(await readAsxQuote('BHP.AX', now)).toBeNull();
    // A reload inside the retry time does not ask the provider again.
    expect(await readAsxQuote('BHP.AX', new Date(+now + 60_000))).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['an empty reply', () => respond([])],
    ['a failed request', () => new Response('error', { status: 500 })],
    ['a reply still missing the new close', () => respond([{ date: '2026-12-10', close: 41.2 }])],
  ])('shows the last checked close, marked as older, after %s', async (_, failure) => {
    const morning = new Date('2026-12-10T22:00:00Z'); // Friday 9 am Sydney: expects Thursday's close.
    fetcher.mockResolvedValueOnce(respond(directory))
      .mockResolvedValueOnce(respond([{ date: '2026-12-09', close: 40.9 }, { date: '2026-12-10', close: 41.2 }]))
      .mockResolvedValueOnce(failure());
    expect(await readAsxQuote('BHP.AX', morning)).toMatchObject({ price: 41.2, previousClose: 40.9, sessionDate: '2026-12-10' });
    const older = await readAsxQuote('BHP.AX', now);
    // The figures are Thursday's own pair, under Thursday's date: never a refused figure, never today's date.
    expect(older).toMatchObject({ valid: true, price: 41.2, previousClose: 40.9, sessionDate: '2026-12-10', olderClose: { expectedSession: '2026-12-11' } });
    expect((await readAsxQuote('BHP.AX', morning))?.olderClose).toBeUndefined();

    // Once the retry time has passed and the provider has the close, the figure moves on and the mark goes.
    for (const key of [...memo.keys()]) if (key.endsWith(':refused')) memo.delete(key);
    fetcher.mockResolvedValueOnce(respond([{ date: '2026-12-10', close: 41.2 }, { date: '2026-12-11', close: 41.75 }]));
    const fresh = await readAsxQuote('BHP.AX', now);
    expect(fresh).toMatchObject({ price: 41.75, previousClose: 41.2, sessionDate: '2026-12-11' });
    expect(fresh?.olderClose).toBeUndefined();
    // Thursday's close keeps the time it was first read.
    expect(memo.get('eodhd:asx:checked:v1:BHP.AX')).toMatchObject({ prior: { session: '2026-12-10', firstSeenAt: morning.toISOString() } });
  });

  it('reserves ten calls for fundamentals only when enabled and stays off-network at the cap', async () => {
    expect(await readAsxFundamentals('BHP.AX')).toBeNull();
    expect(reserve).not.toHaveBeenCalled();
    vi.stubEnv('EODHD_ASX_FUNDAMENTALS', 'true');
    reserve.mockResolvedValueOnce(0);
    expect(await readAsxFundamentals('BHP.AX')).toBeNull();
    expect(reserve.mock.calls[0][0].slice(-2)).toEqual([10, 20]);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('keeps split-adjusted dividends and restates closes for splits alone', async () => {
    vi.stubEnv('EODHD_ASX_FULL_HISTORY', 'true');
    fetcher.mockImplementation(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path.includes('/div/')) return respond([{ date: '2025-01-01', currency: 'AUD', value: 0.65, unadjustedValue: 1.30 }]);
      if (path.includes('/splits/')) return respond([{ date: '2025-02-01', split: '2/1' }]);
      return respond([{ date: '2025-01-10', close: 40, adjusted_close: 17 }]);
    });
    expect(await readAsxActions('BHP.AX', now.getTime())).toMatchObject({
      dividends: [{ exDate: '2025-01-01', amount: 0.65 }],
      splits: [{ date: '2025-02-01', factor: 2 }],
      closes: { '2025-01-10': 20 },
    });
    // Kept for a day, and asked for again only by a caller that needs a list from after it was read.
    fetcher.mockClear();
    const later = now.getTime() + 60 * 60_000;
    await readAsxActions('BHP.AX', later, now.getTime());
    expect(fetcher).not.toHaveBeenCalled();
    await readAsxActions('BHP.AX', later, later);
    expect(fetcher).toHaveBeenCalled();
  });
});
