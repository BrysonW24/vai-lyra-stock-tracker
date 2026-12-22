/** An account reader can change a watched name, remove it, and add it again (the row is switched off, not deleted). */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Row = Record<string, unknown> & { id: string; user_id: string; symbol: string; is_active: boolean };
let rows: Row[] = [];
let failWith: string | null = null;

/** A table with the one rule that matters here: (user_id, symbol) is unique, switched off or not. */
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({
      insert: ([row]: Row[]) => ({
        select: () => ({
          single: async () => {
            if (rows.some((r) => r.user_id === row.user_id && r.symbol === row.symbol)) return { data: null, error: { code: '23505', message: 'unique' } };
            const saved = { ...row, id: `row-${rows.length + 1}` };
            rows.push(saved);
            return { data: saved, error: null };
          },
        }),
      }),
      update: (values: Record<string, unknown>) => {
        const wanted: Array<[string, unknown]> = [];
        const run = () => {
          if (failWith) return { data: null, error: { message: failWith } };
          const found = rows.filter((r) => wanted.every(([key, value]) => r[key] === value));
          found.forEach((r) => Object.assign(r, values));
          return { data: found[0] ?? null, error: null };
        };
        const query = {
          eq: (key: string, value: unknown) => (wanted.push([key, value]), query),
          is: (key: string, value: null) => (wanted.push([key, value]), query),
          select: () => query,
          maybeSingle: async () => run(),
          then: (done: (result: unknown) => unknown) => Promise.resolve(run()).then(done),
        };
        return query;
      },
    }),
  }),
}));
vi.mock('@/lib/supabase/ticker', () => ({ ensureTickerExists: async (s: string) => ({ ok: true, symbol: s }) }));
vi.mock('@/lib/twin/state-at-add', () => ({ stateAtAdd: async () => ({ signalScore: null, lifecycleStage: null, backingStrength: null }) }));

import { DELETE, PATCH, POST } from '@/app/api/watchlist/route';

const call = async (handler: (request: NextRequest) => Promise<Response>, method: string, body: object) => {
  const response = await handler(new NextRequest('http://localhost/api/watchlist', { method, body: JSON.stringify(body) }));
  return { status: response.status, ...((await response.json()) as { ok: boolean; error?: string }) };
};

beforeEach(() => {
  rows = [];
  failWith = null;
});

describe('an account watch row', () => {
  it('can be added again after it was removed, with the new level', async () => {
    await call(POST, 'POST', { symbol: 'NVDA', targetPrice: '100', notes: 'first' });
    expect((await call(DELETE, 'DELETE', { id: 'row-1' })).ok).toBe(true);
    expect(rows[0].is_active).toBe(false);

    expect((await call(POST, 'POST', { symbol: 'NVDA', targetPrice: '90' })).ok).toBe(true);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ is_active: true, target_price: 90, notes: null, move_steps_already_past: null });
  });

  it('still refuses a name that is being watched, and keeps its rule', async () => {
    await call(POST, 'POST', { symbol: 'NVDA', targetPrice: '100' });
    const again = await call(POST, 'POST', { symbol: 'NVDA', targetPrice: '90' });
    expect(again.ok).toBe(false);
    expect(again.error).toContain('already in your watchlist');
    expect(rows[0].target_price).toBe(100);
  });

  it('changes level, score and note, clears the level when the box is empty, and leaves the rest', async () => {
    await call(POST, 'POST', { symbol: 'NVDA', targetPrice: '100', rsiMin: '30' });
    expect((await call(PATCH, 'PATCH', { id: 'row-1', targetPrice: '120', targetSignalScore: '70', notes: 'add zone' })).ok).toBe(true);
    expect(rows[0]).toMatchObject({ target_price: 120, target_signal_score: 70, notes: 'add zone', rsi_min: 30 });
    await call(PATCH, 'PATCH', { id: 'row-1', targetPrice: '' });
    expect(rows[0].target_price).toBeNull();
    expect((await call(PATCH, 'PATCH', { id: 'row-1', targetPrice: '-1' })).status).toBe(400);
  });

  it('levelOnly changes the price level alone, and only while it is still the one the card showed', async () => {
    await call(POST, 'POST', { symbol: 'NVDA', targetPrice: '100', targetSignalScore: '80', notes: 'mine' });
    expect((await call(PATCH, 'PATCH', { id: 'row-1', levelOnly: true, targetPrice: 150, whileLevel: 100 })).ok).toBe(true);
    expect(rows[0]).toMatchObject({ target_price: 150, target_signal_score: 80, notes: 'mine' });

    // Edited elsewhere since: the undo leaves it alone and says so.
    rows[0].target_price = 160;
    const undo = await call(PATCH, 'PATCH', { id: 'row-1', levelOnly: true, targetPrice: 100, whileLevel: 150 });
    expect(undo).toMatchObject({ ok: false, status: 404, error: 'That level has changed since, or the name was removed, so it was left alone.' });
    expect(rows[0].target_price).toBe(160);

    // No level before: undo clears it, and a card for a name with no level needs it still to have none.
    expect((await call(PATCH, 'PATCH', { id: 'row-1', levelOnly: true, targetPrice: '', whileLevel: 160 })).ok).toBe(true);
    expect(rows[0].target_price).toBeNull();
    expect((await call(PATCH, 'PATCH', { id: 'row-1', levelOnly: true, targetPrice: 90, whileLevel: null })).ok).toBe(true);
    expect(rows[0].target_price).toBe(90);
  });

  it('never passes a database message to the reader', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    failWith = 'invalid input syntax for type uuid: "x"';
    const result = await call(PATCH, 'PATCH', { id: 'x', targetPrice: '9' });
    expect(result.error).toBe('Could not save that change, try again.');
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it('does not edit a removed row or another reader’s row', async () => {
    rows = [{ id: 'theirs', user_id: 'u2', symbol: 'AMD', is_active: true, target_price: 5 }];
    expect((await call(PATCH, 'PATCH', { id: 'theirs', targetPrice: '9' })).status).toBe(404);
    await call(POST, 'POST', { symbol: 'NVDA' });
    await call(DELETE, 'DELETE', { id: 'row-2' });
    expect((await call(PATCH, 'PATCH', { id: 'row-2', targetPrice: '9' })).status).toBe(404);
    expect(rows[0].target_price).toBe(5);
  });
});
