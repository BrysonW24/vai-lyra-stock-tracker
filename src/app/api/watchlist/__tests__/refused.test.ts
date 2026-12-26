/** Setup leaves a name out only when the account refuses it for good, so the answer says which kind of "no" it is. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let ticker: { ok: boolean; symbol?: string; error?: string; refused?: true };
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ insert: () => ({ select: () => ({ single: async () => ({ data: null, error: { code: '08006', message: 'connection failure' } }) }) }) }),
  }),
}));
vi.mock('@/lib/supabase/ticker', () => ({ ensureTickerExists: async () => ticker }));
vi.mock('@/lib/twin/state-at-add', () => ({ stateAtAdd: async () => ({ signalScore: null, lifecycleStage: null, backingStrength: null }) }));

import { POST } from '@/app/api/watchlist/route';

const add = async (body: object) => {
  const response = await POST(new NextRequest('http://localhost/api/watchlist', { method: 'POST', body: JSON.stringify(body) }));
  return { status: response.status, refused: ((await response.json()) as { refused?: boolean }).refused };
};

beforeEach(() => {
  ticker = { ok: true, symbol: 'NVDA' };
});

describe('POST /api/watchlist, when it does not add the name', () => {
  it('marks a name Lyra will never take, and a rule that can never be saved', async () => {
    ticker = { ok: false, error: 'No such name.', refused: true };
    expect(await add({ symbol: 'ZZZZ' })).toEqual({ status: 400, refused: true });
    ticker = { ok: true, symbol: 'NVDA' };
    expect(await add({ symbol: 'NVDA', targetPrice: 'cheap' })).toEqual({ status: 400, refused: true });
  });

  it('does not mark a lookup or a write that only failed', async () => {
    expect(await add({ symbol: 'NVDA' })).toEqual({ status: 400, refused: undefined });
    ticker = { ok: false, error: 'Lyra could not look up NVDA, try again.' };
    expect(await add({ symbol: 'NVDA' })).toEqual({ status: 400, refused: undefined });
  });
});
