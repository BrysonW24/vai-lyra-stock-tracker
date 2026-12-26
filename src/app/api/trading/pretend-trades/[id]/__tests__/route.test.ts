/** One pretend trade for its own page: the signed-in person's own only, never saved in between. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetRateLimits } from '@/lib/ratelimit';

const db = vi.hoisted(() => ({
  configured: true,
  user: null as { id: string } | null,
  signInError: null as { name: string } | null,
  rows: [] as Array<Record<string, unknown>>,
  readError: null as { code: string; message: string } | null,
  selected: [] as string[],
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

import { GET } from '../route';

const A = '3f6f2a51-6a0e-4a4f-9f6d-0d1c6c1f0a01';
const B = '3f6f2a51-6a0e-4a4f-9f6d-0d1c6c1f0a02';
const idea = (user_id: string, paper_trade_id: string, symbol: string) => ({
  user_id, symbol, paper_trade_id, came_from: 'radar', bought_at: '2026-12-01T15:04:05+00:00', reason: null, currency: 'USD', entry_price: 182,
  stop_price: null, target_price: null, index_symbol: 'QQQ', index_entry_price: 600, index_exit_price: null, stop_reached_on: null, target_reached_on: null,
  levels_checked_to: null, return_5d: 1.1, return_20d: null, return_60d: null, index_return_5d: 0.4, index_return_20d: null, index_return_60d: null,
  paper_trades: { entry_price: 182, quantity: 10, price_day: '2026-12-01', reasons: [{ short: 'Near its 60-day low', long: '3% above its 60-day low' }], exit_time: null, exit_price: null },
});
const ask = (id: string) => GET(new Request(`http://localhost/api/trading/pretend-trades/${id}`), { params: Promise.resolve({ id }) });

beforeEach(() => {
  resetRateLimits();
  Object.assign(db, {
    configured: true, user: null, signInError: null, readError: null, selected: [],
    rows: [idea('reader-a', A, 'NVDA'), idea('reader-b', B, 'AMD')],
  });
});

describe('GET /api/trading/pretend-trades/[id]', () => {
  it("answers with the signed-in person's own trade, its shares, where it came from and the tags kept at the buy", async () => {
    db.user = { id: 'reader-a' };
    const response = await ask(A);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(body).toMatchObject({ state: 'ready', shares: 10, cameFrom: 'radar', fundPaid: 600 });
    expect(body.trade).toMatchObject({ id: A, symbol: 'NVDA', lyraReasons: { tags: ['Near its 60-day low'], day: '2026-12-01' }, latest: { days: 5, pct: 1.1, indexPct: 0.4 } });
    expect(db.selected[0]).toContain('came_from');
    expect(db.selected[0]).toContain('paper_trades(quantity, ');
  });

  it("reads another person's trade as one that never was", async () => {
    db.user = { id: 'reader-a' };
    const response = await ask(B);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ state: 'not_found' });
  });

  it('refuses an id that is not one before reading anything', async () => {
    db.user = { id: 'reader-a' };
    for (const id of ['NVDA', "1' or '1'='1", '../' + A]) expect(await (await ask(id)).json()).toEqual({ state: 'not_found' });
    expect(db.selected).toEqual([]);
  });

  it('gives a visitor nothing, and a site with no accounts nothing', async () => {
    expect(await (await ask(A)).json()).toEqual({ state: 'signed_out' });
    db.configured = false;
    expect(await (await ask(A)).json()).toEqual({ state: 'signed_out' });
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

  it('lets one person open their trades sixty times a minute, then reads nothing more', async () => {
    db.user = { id: 'reader-a' };
    for (let i = 0; i < 60; i += 1) expect((await ask(A)).status).toBe(200);
    db.selected = [];
    const over = await ask(A);
    expect(over.status).toBe(429);
    expect(await over.json()).toEqual({ state: 'failed' });
    expect(db.selected).toEqual([]);
    // Another person's minute is their own.
    db.user = { id: 'reader-b' };
    expect((await ask(B)).status).toBe(200);
  });
});
