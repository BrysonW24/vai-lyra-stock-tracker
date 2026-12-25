/** "Did it pay?" for one trade: the reader's own only, and a missing price is said and never guessed. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetRateLimits } from '@/lib/ratelimit';

const MINE = '3f6f2a51-6a0e-4a4f-9f6d-0d1c6c1f0a01';
const THEIRS = '3f6f2a51-6a0e-4a4f-9f6d-0d1c6c1f0a02';

const db = vi.hoisted(() => ({
  configured: true,
  user: null as { id: string } | null,
  signInError: null as { name: string } | null,
  rows: [] as Array<Record<string, unknown>>,
  readError: null as { code: string; message: string } | null,
}));
const market = vi.hoisted(() => ({ closes: vi.fn(), actions: vi.fn() }));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => {
    if (!db.configured) return null;
    return {
      auth: { getUser: async () => ({ data: { user: db.user }, error: db.signInError }) },
      from: () => {
        let held = db.rows;
        const query = {
          select: () => query,
          eq: (column: string, value: unknown) => {
            held = held.filter((row) => row[column] === value);
            return query;
          },
          limit: async (n: number) => (db.readError ? { data: null, error: db.readError } : { data: held.slice(0, n), error: null }),
        };
        return query;
      },
    };
  },
}));
vi.mock('@/lib/market/daily-closes', async (original) => ({ ...(await original<typeof import('@/lib/market/daily-closes')>()), readDailyCloses: market.closes }));
vi.mock('@/lib/market/corporate-actions', async (original) => ({ ...(await original<typeof import('@/lib/market/corporate-actions')>()), readActions: market.actions }));

import { GET } from '../route';

const idea = (over: Record<string, unknown> = {}) => ({
  user_id: 'reader-a', paper_trade_id: MINE, symbol: 'TXN', bought_at: '2026-12-15T15:04:05+00:00', reason: 'My own words', currency: 'USD', entry_price: 200,
  stop_price: null, target_price: null, index_symbol: 'QQQ', index_entry_price: 600, index_exit_price: null, stop_reached_on: null, target_reached_on: null,
  levels_checked_to: null, return_5d: null, return_20d: null, return_60d: null, index_return_5d: null, index_return_20d: null, index_return_60d: null,
  paper_trades: { entry_price: 200, price_day: '2026-12-15', exit_time: null, exit_price: null },
  ...over,
});
const DAYS = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'];
const PRICES: Record<string, number[]> = { TXN: [195, 198, 210, 208.4], QQQ: [595, 601, 603, 606] };

const ask = async (id = MINE) => {
  const response = await GET(new Request(`http://localhost/api/trading/pretend-trades/${id}/prices`), { params: Promise.resolve({ id }) });
  return { status: response.status, cache: response.headers.get('cache-control'), body: await response.json() };
};
const lastPct = (line: { points: Array<{ pct: number }> }) => line.points.at(-1)?.pct;

beforeEach(() => {
  resetRateLimits();
  Object.assign(db, { configured: true, user: { id: 'reader-a' }, signInError: null, rows: [idea(), idea({ user_id: 'reader-b', paper_trade_id: THEIRS, symbol: 'AMD' })], readError: null });
  market.closes.mockReset().mockImplementation(async (symbol: string) => (PRICES[symbol] ? { dates: DAYS, closes: PRICES[symbol], lastDayFinished: true } : null));
  market.actions.mockReset().mockResolvedValue({ currency: 'USD', dividends: [], splits: [], readAt: '2026-12-17T22:00:00Z' });
});

describe('GET /api/trading/pretend-trades/<id>/prices', () => {
  it('gives the share and the fund over the same days, each with its source and dates, and no cache keeps it', async () => {
    const { status, cache, body } = await ask();
    expect(status).toBe(200);
    expect(cache).toBe('private, no-store');
    expect(body).toMatchObject({
      state: 'ready',
      share: { state: 'ready', symbol: 'TXN', source: 'Yahoo Finance', from: { on: '2026-12-15', price: 200 }, to: '2026-12-17' },
      index: { state: 'ready', symbol: 'QQQ', source: 'Yahoo Finance', from: { on: '2026-12-15', price: 600 }, to: '2026-12-17' },
    });
    expect(lastPct(body.share)).toBe(4.2);
    expect(lastPct(body.index)).toBe(1);
  });

  it('measures from the day the price paid is from, as the nightly results are', async () => {
    db.rows = [idea({ bought_at: '2026-12-16T13:00:00+00:00' })];
    const { body } = await ask();
    expect(body.share.points.map((point: { on: string }) => point.on)).toEqual(['2026-12-15', '2026-12-16', '2026-12-17']);
  });

  it('keeps going after a sale, for what the share did next', async () => {
    db.rows = [idea({ paper_trades: { entry_price: 200, price_day: '2026-12-15', exit_time: '2026-12-16T19:00:00+00:00', exit_price: 209 } })];
    const { body } = await ask();
    expect(body.share.to).toBe('2026-12-17');
  });

  it('says there is no index price when none was kept at the buy, and still gives the share', async () => {
    db.rows = [idea({ index_entry_price: null })];
    const { body } = await ask();
    expect(body.index).toEqual({ state: 'no_price', symbol: 'QQQ', why: 'no_start' });
    expect(body.share.state).toBe('ready');
    expect(market.closes.mock.calls.map(([symbol]) => symbol)).toEqual(['TXN']);
  });

  it('says so when Lyra has no fund for the currency', async () => {
    db.rows = [idea({ symbol: 'VOD.L', currency: null, index_symbol: null, index_entry_price: null })];
    expect((await ask()).body.index).toEqual({ state: 'no_price', symbol: null, why: 'no_fund' });
  });

  it('gives whichever line could be read when the other could not', async () => {
    market.closes.mockImplementation(async (symbol: string) => (symbol === 'TXN' ? { dates: DAYS, closes: PRICES.TXN, lastDayFinished: true } : null));
    const { status, body } = await ask();
    expect(status).toBe(200);
    expect(body.index).toEqual({ state: 'no_price', symbol: 'QQQ', why: 'not_read' });
    expect(body.share.state).toBe('ready');
  });

  it('shows no line when the splits could not be read', async () => {
    market.actions.mockResolvedValue({ currency: 'USD', dividends: [], splits: [], readAt: '2026-12-17T22:00:00Z', splitsKnown: false });
    expect((await ask()).body.share).toEqual({ state: 'no_price', symbol: 'TXN', why: 'not_read' });
  });

  it('gives no line that disagrees with the result Lyra kept, and leaves the other alone', async () => {
    // The fifth trading day after 15 December is the 22nd. TXN's closes are restated for a 5-for-4 split not listed yet.
    const days = [...DAYS, '2026-12-22'];
    const restated: Record<string, number[]> = { TXN: [156, 158.4, 168, 166.72, 166.72], QQQ: [...PRICES.QQQ!, 606] };
    market.closes.mockImplementation(async (symbol: string) => ({ dates: days, closes: restated[symbol], lastDayFinished: true }));
    db.rows = [idea({ return_5d: 4.2, index_return_5d: 1 })];
    const { body } = await ask();
    expect(body.share).toEqual({ state: 'no_price', symbol: 'TXN', why: 'no_match' });
    expect(body.index).toMatchObject({ state: 'ready', to: '2026-12-22' });
  });

  it('never asks for the prices of a retired name', async () => {
    // ANSS is retired by hand, so this holds with no database.
    db.rows = [idea({ symbol: 'ANSS' })];
    expect((await ask()).body.share).toEqual({ state: 'no_price', symbol: 'ANSS', why: 'not_read' });
    expect(market.closes.mock.calls.map(([symbol]) => symbol)).toEqual(['QQQ']);
  });

  it("answers not found for somebody else's trade, one that is not there and an id that is not one, and reads no prices", async () => {
    for (const id of [THEIRS, '3f6f2a51-6a0e-4a4f-9f6d-0d1c6c1f0a99', 'NVDA']) {
      expect(await ask(id)).toMatchObject({ status: 200, body: { state: 'not_found' } });
    }
    expect(market.closes).not.toHaveBeenCalled();
  });

  it('tells a failed read from no trade, and a sign-in it could not check from nobody signed in', async () => {
    db.readError = { code: '57014', message: 'timeout' };
    expect(await ask()).toMatchObject({ status: 503, body: { state: 'failed' } });
    db.readError = { code: 'PGRST205', message: 'no table' };
    expect(await ask()).toMatchObject({ status: 200, body: { state: 'not_found' } });
    Object.assign(db, { user: null, signInError: { name: 'AuthRetryableFetchError' } });
    expect(await ask()).toMatchObject({ status: 503, body: { state: 'failed' } });
    db.signInError = { name: 'AuthSessionMissingError' };
    expect(await ask()).toMatchObject({ status: 200, body: { state: 'signed_out' } });
    db.configured = false;
    expect((await ask()).body).toEqual({ state: 'signed_out' });
  });

  it('stops answering one reader who asks far too often', async () => {
    const replies: number[] = [];
    for (let time = 0; time < 31; time++) replies.push((await ask()).status);
    expect(replies.slice(0, 30).every((status) => status === 200)).toBe(true);
    expect(replies[30]).toBe(429);
  });
});
