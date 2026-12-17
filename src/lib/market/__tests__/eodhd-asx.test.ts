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
  });
});
