/** One person's own pretend trades: theirs only, never saved in between, and a failed read never reads as "none". */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  configured: true,
  user: null as { id: string } | null,
  signInError: null as { name: string } | null,
  rows: [] as Array<Record<string, unknown>>,
  readError: null as { code: string; message: string } | null,
  askedFor: [] as unknown[],
}));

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
            db.askedFor.push(value);
            held = held.filter((row) => row[column] === value);
            return query;
          },
          order: () => query,
          range: async (from: number, to: number) => (db.readError ? { data: null, error: db.readError } : { data: held.slice(from, to + 1), error: null }),
        };
        return query;
      },
    };
  },
}));

import { GET } from '../route';

const idea = (user_id: string, symbol: string) => ({
  user_id, symbol, paper_trade_id: `${user_id}-${symbol}`, bought_at: '2026-11-23T15:04:05+00:00', reason: 'My own words', currency: 'USD', entry_price: 182,
  stop_price: null, target_price: null, index_symbol: 'QQQ', index_entry_price: 600, index_exit_price: null, stop_reached_on: null, target_reached_on: null,
  levels_checked_to: null, return_5d: 1.1, return_20d: null, return_60d: null, index_return_5d: 0.4, index_return_20d: null, index_return_60d: null,
  paper_trades: { entry_price: 182, exit_time: null, exit_price: null },
});

beforeEach(() => {
  Object.assign(db, { configured: true, user: null, signInError: null, rows: [idea('reader-a', 'NVDA'), idea('reader-b', 'AMD')], readError: null, askedFor: [] });
});

describe('GET /api/trading/pretend-trades', () => {
  it("answers with the signed-in person's own trades and nobody else's, and tells every cache to keep none of it", async () => {
    db.user = { id: 'reader-a' };
    const response = await GET();
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(body.state).toBe('ready');
    expect(body.trades.map((trade: { symbol: string }) => trade.symbol)).toEqual(['NVDA']);
    expect(body.trades[0]).toMatchObject({ reason: 'My own words', latest: { days: 5, pct: 1.1, indexPct: 0.4 } });
    expect(db.askedFor).toEqual(['reader-a']);
  });

  it('answers none for someone who has kept none', async () => {
    db.user = { id: 'reader-c' };
    expect(await (await GET()).json()).toEqual({ state: 'none' });
  });

  it('reads nothing for a visitor, or on a site with no accounts', async () => {
    db.signInError = { name: 'AuthSessionMissingError' };
    expect(await (await GET()).json()).toEqual({ state: 'signed_out' });
    db.configured = false;
    expect(await (await GET()).json()).toEqual({ state: 'signed_out' });
    expect(db.askedFor).toEqual([]);
  });

  it('says a failed read failed: of the trades, and of the sign-in', async () => {
    db.user = { id: 'reader-a' };
    db.readError = { code: '57014', message: 'canceling statement due to statement timeout' };
    const unread = await GET();
    expect(unread.status).toBe(503);
    expect(await unread.json()).toEqual({ state: 'failed' });
    Object.assign(db, { user: null, readError: null, signInError: { name: 'AuthRetryableFetchError' } });
    const unknown = await GET();
    expect(unknown.status).toBe(503);
    expect(await unknown.json()).toEqual({ state: 'failed' });
  });
});
