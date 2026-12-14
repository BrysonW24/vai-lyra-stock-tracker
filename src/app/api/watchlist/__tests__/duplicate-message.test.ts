/** Follow-up to #369: adding a name an account already watches is refused, and the reader is told what happened. */
import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({
      insert: () => ({ select: () => ({ single: async () => ({ data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } }) }) }),
      // No switched-off row to bring back: the name is being watched now.
      update: () => {
        const none = { eq: () => none, select: () => none, maybeSingle: async () => ({ data: null, error: null }) };
        return none;
      },
    }),
  }),
}));
vi.mock('@/lib/supabase/ticker', () => ({ ensureTickerExists: async (s: string) => ({ ok: true, symbol: s }) }));
vi.mock('@/lib/twin/state-at-add', () => ({ stateAtAdd: async () => ({ signalScore: null, lifecycleStage: null, backingStrength: null }) }));

import { POST } from '@/app/api/watchlist/route';

describe('POST /api/watchlist on a name already watched', () => {
  it('says nothing changed and the earlier rule is kept, and still matches the onboarding duplicate pattern', async () => {
    const response = await POST(new NextRequest('http://localhost/api/watchlist', { method: 'POST', body: JSON.stringify({ symbol: 'NVDA' }) }));
    const body = (await response.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).toContain('already in your watchlist');
    expect(body.error).toContain('Nothing was changed: your earlier rule is kept.');
    expect(body.error).toMatch(/already in your watchlist/i);
  });
});
