/** One pretend trade for its own page: the signed-in person's own only, never saved in between, closes read for it alone. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  configured: true,
  user: null as { id: string } | null,
  signInError: null as { name: string } | null,
  rows: [] as Array<Record<string, unknown>>,
  readError: null as { code: string; message: string } | null,
  selected: [] as string[],
  bars: {} as Record<string, { closes: number[]; times: number[]; timezone: string } | null>,
  fetched: [] as string[],
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => {
    if (!db.configured) return null;
    return {
      auth: { getUser: async () => ({ data: { user: db.user }, error: db.signInError }) },
      from: () => {
        let held = db.rows;
        const query = {
          select: (columns: string) => (db.selected.push(columns), query),
          eq: (column: string, value: unknown) => ((held = held.filter((each) => each[column] === value)), query),
          limit: async (n: number) => (db.readError ? { data: null, error: db.readError } : { data: held.slice(0, n), error: null }),
        };
        return query;
      },
    };
  },
}));
vi.mock('@/lib/world/fetch', async (original) => ({
  ...(await original<typeof import('@/lib/world/fetch')>()),
  fetchDailyBars: async (symbol: string) => (db.fetched.push(symbol), db.bars[symbol] ?? null),
}));

import { GET } from '../route';

const A = '3f6f2a51-6a0e-4a4f-9f6d-0d1c6c1f0a01';
const B = '3f6f2a51-6a0e-4a4f-9f6d-0d1c6c1f0a02';
const idea = (user_id: string, paper_trade_id: string, symbol: string) => ({
  user_id, symbol, paper_trade_id, came_from: 'radar', bought_at: '2026-12-01T15:04:05+00:00', reason: null, currency: 'USD', entry_price: 182,
  stop_price: null, target_price: null, index_symbol: 'QQQ', index_entry_price: 600, index_exit_price: null, stop_reached_on: null, target_reached_on: null,
  levels_checked_to: null, return_5d: 1.1, return_20d: null, return_60d: null, index_return_5d: 0.4, index_return_20d: null, index_return_60d: null,
  paper_trades: { entry_price: 182, quantity: 10, price_day: '2026-12-01', reasons: [{ short: 'Near its 60-day low', long: '3% above its 60-day low' }], exit_time: null, exit_price: null },
});
/** Daily bars at the New York close (21:00 UTC in December) of each day. */
const bars = (days: string[], closes: number[]) => ({ closes, times: days.map((day) => Date.parse(`${day}T21:00:00Z`) / 1000), timezone: 'America/New_York' });
const DAYS = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'];
const ask = (id: string) => GET(new Request(`http://localhost/api/trading/pretend-trades/${id}`), { params: Promise.resolve({ id }) });

beforeEach(() => {
  Object.assign(db, {
    configured: true, user: null, signInError: null, readError: null, selected: [], fetched: [],
    rows: [idea('reader-a', A, 'NVDA'), idea('reader-b', B, 'AMD')],
    bars: { NVDA: bars(DAYS, [180, 182, 191.1, 186.55]), QQQ: bars(DAYS, [598, 600, 606, 603]) },
  });
});

describe('GET /api/trading/pretend-trades/[id]', () => {
  it("answers with the signed-in person's own trade, its shares, where it came from and the tags kept at the buy", async () => {
    db.user = { id: 'reader-a' };
    const response = await ask(A);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(body).toMatchObject({ state: 'ready', shares: 10, cameFrom: 'radar', fundPaid: 600, noLines: null, source: 'Yahoo Finance' });
    expect(body.trade).toMatchObject({ id: A, symbol: 'NVDA', lyraReasons: { tags: ['Near its 60-day low'], day: '2026-12-01' }, latest: { days: 5, pct: 1.1, indexPct: 0.4 } });
    expect(db.selected[0]).toContain('came_from');
    expect(db.selected[0]).toContain('paper_trades(quantity, ');
  });

  it('gives both lines from the price paid, a figure a trading day, with the close they end on', async () => {
    db.user = { id: 'reader-a' };
    const { lines } = await (await ask(A)).json();
    expect(lines.days).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
    expect(lines.share.map((value: number) => Number(value.toFixed(1)))).toEqual([0, 5, 2.5]);
    expect(lines.fund.map((value: number) => Number(value.toFixed(1)))).toEqual([0, 1, 0.5]);
    expect(lines.lastDay).toBe('2026-12-03');
    expect(db.fetched.sort()).toEqual(['NVDA', 'QQQ']);
  });

  it('still answers with the trade, and no lines, when the daily closes could not be read', async () => {
    db.user = { id: 'reader-a' };
    db.bars = {};
    const body = await (await ask(A)).json();
    expect(body).toMatchObject({ state: 'ready', lines: null, noLines: 'not_read', trade: { symbol: 'NVDA' } });
  });

  it('draws no line across a share split, says why, and still gives the trade', async () => {
    db.user = { id: 'reader-a' };
    // Paid 182 a share; after a 2-for-1 split the source restates every close at half.
    db.bars.NVDA = bars(DAYS, [90, 91, 95.55, 93.28]);
    const body = await (await ask(A)).json();
    expect(body).toMatchObject({ state: 'ready', lines: null, noLines: 'split', trade: { symbol: 'NVDA', boughtPrice: 182 } });
  });

  it("reads another person's trade as one that never was, and fetches nothing for it", async () => {
    db.user = { id: 'reader-a' };
    const response = await ask(B);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ state: 'not_found' });
    expect(db.fetched).toEqual([]);
  });

  it('refuses an id that is not one before reading anything', async () => {
    db.user = { id: 'reader-a' };
    for (const id of ['NVDA', "1' or '1'='1", '../' + A]) expect(await (await ask(id)).json()).toEqual({ state: 'not_found' });
    expect(db.selected).toEqual([]);
    expect(db.fetched).toEqual([]);
  });

  it('gives a visitor nothing, and a site with no accounts nothing, and fetches no prices for them', async () => {
    expect(await (await ask(A)).json()).toEqual({ state: 'signed_out' });
    db.configured = false;
    expect(await (await ask(A)).json()).toEqual({ state: 'signed_out' });
    expect(db.fetched).toEqual([]);
  });

  it('never reads a sign-in that could not be checked, or a read that failed, as nothing there', async () => {
    db.signInError = { name: 'AuthRetryableFetchError' };
    const unsure = await ask(A);
    expect(unsure.status).toBe(503);
    expect(await unsure.json()).toEqual({ state: 'failed' });
    Object.assign(db, { signInError: null, user: { id: 'reader-a' }, readError: { code: '57014', message: 'timeout' } });
    const failed = await ask(A);
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({ state: 'failed' });
  });
});
