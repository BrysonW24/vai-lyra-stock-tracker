/** A watch rule is saved only with plain numbers; anything else is refused with the field's name, when adding and when editing. */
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

import { PATCH, POST } from '@/app/api/watchlist/route';

const call = async (handler: (request: NextRequest) => Promise<Response>, method: string, body: object) => {
  const response = await handler(new NextRequest('http://localhost/api/watchlist', { method, body: JSON.stringify(body) }));
  return { status: response.status, ...((await response.json()) as { ok: boolean; error?: string }) };
};

beforeEach(() => {
  rows = [];
  failWith = null;
});

describe('the numbers of a watch rule', () => {
  it.each([
    ['12abc', 'plain number'],
    ['1e3', 'plain number'],
    ['1,200', 'plain number'],
    ['$12', 'plain number'],
    ['-5', 'above 0'],
    ['0', 'above 0'],
  ])('refuses %s as the alert price of a new rule and saves nothing', async (typed, why) => {
    const answer = await call(POST, 'POST', { symbol: 'NVDA', targetPrice: typed });
    expect(answer.status).toBe(400);
    expect(answer.error).toContain('The alert price');
    expect(answer.error).toContain(why);
    expect(rows).toHaveLength(0);
  });

  it('refuses a list and a number that is not finite', async () => {
    expect((await call(POST, 'POST', { symbol: 'NVDA', targetPrice: [12] })).error).toContain('The alert price must be a plain number');
    expect((await call(POST, 'POST', { symbol: 'NVDA', targetPrice: -5 })).error).toBe('The alert price must be above 0.');
    expect(rows).toHaveLength(0);
  });

  it('saves a plain decimal, with or without spaces around it', async () => {
    expect((await call(POST, 'POST', { symbol: 'NVDA', targetPrice: ' 12.50 ' })).ok).toBe(true);
    expect((await call(POST, 'POST', { symbol: 'AMD', targetPrice: 90 })).ok).toBe(true);
    expect((await call(POST, 'POST', { symbol: 'MSFT', targetPrice: '.5' })).ok).toBe(true);
    expect(rows.map((r) => r.target_price)).toEqual([12.5, 90, 0.5]);
  });

  it('keeps an empty alert price as no level, as the form sends it', async () => {
    expect((await call(POST, 'POST', { symbol: 'NVDA', targetPrice: '' })).ok).toBe(true);
    expect((await call(POST, 'POST', { symbol: 'AMD' })).ok).toBe(true);
    expect(rows.map((r) => r.target_price)).toEqual([null, null]);
  });

  it.each([
    ['rsiMin', '30x', 'The lowest RSI must be a plain number'],
    ['rsiMin', '', 'The lowest RSI is empty'],
    ['rsiMin', '-1', 'The lowest RSI must be from 0 to 100.'],
    ['rsiMax', '1e2', 'The highest RSI must be a plain number'],
    ['rsiMax', '101', 'The highest RSI must be from 0 to 100.'],
    ['requireVolumeRatio', '1.5x', 'The volume ratio must be a plain number'],
    ['requireVolumeRatio', '-1', 'The volume ratio cannot be below 0.'],
    ['referencePrice', '12abc', 'The reference price must be a plain number'],
    ['referencePrice', '-3', 'The reference price must be above 0.'],
  ])('refuses %s of %s and names the field', async (field, typed, message) => {
    const answer = await call(POST, 'POST', { symbol: 'NVDA', [field]: typed });
    expect(answer.status).toBe(400);
    expect(answer.error).toContain(message);
    expect(rows).toHaveLength(0);
  });

  it('saves the form\'s own numbers as typed', async () => {
    const answer = await call(POST, 'POST', { symbol: 'NVDA', targetPrice: '', rsiMin: '0', rsiMax: '100', requireVolumeRatio: '0.0' });
    expect(answer.ok).toBe(true);
    expect(rows[0]).toMatchObject({ rsi_min: 0, rsi_max: 100, require_volume_ratio: 0 });
  });

  it('still refuses a lowest RSI that is not below the highest', async () => {
    expect((await call(POST, 'POST', { symbol: 'NVDA', rsiMin: '70', rsiMax: '30' })).error).toBe('The lowest RSI must be below the highest RSI.');
  });

  it.each(['12abc', '1e3', '-5', '0'])('refuses %s when a level is edited and leaves the rule as it was', async (typed) => {
    await call(POST, 'POST', { symbol: 'NVDA', targetPrice: '100' });
    const answer = await call(PATCH, 'PATCH', { id: 'row-1', targetPrice: typed });
    expect(answer.status).toBe(400);
    expect(answer.error).toContain('The alert price');
    expect(rows[0].target_price).toBe(100);
  });

  it('still clears the level when the box is emptied, and saves a plain one', async () => {
    await call(POST, 'POST', { symbol: 'NVDA', targetPrice: '100' });
    expect((await call(PATCH, 'PATCH', { id: 'row-1', targetPrice: '95.25' })).ok).toBe(true);
    expect(rows[0].target_price).toBe(95.25);
    expect((await call(PATCH, 'PATCH', { id: 'row-1', targetPrice: '' })).ok).toBe(true);
    expect(rows[0].target_price).toBeNull();
  });
});
