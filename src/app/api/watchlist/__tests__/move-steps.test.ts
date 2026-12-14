/** The 20% move step (founder, 13 Dec 2026): a name added without a list gets the eight steps; a chosen list is kept. */
import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const inserted: Array<{ movement_alert_pcts: number[] }> = [];
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({
      insert: (rows: Array<{ movement_alert_pcts: number[] }>) => {
        inserted.push(...rows);
        return { select: () => ({ single: async () => ({ data: rows[0], error: null }) }) };
      },
    }),
  }),
}));
vi.mock('@/lib/supabase/ticker', () => ({ ensureTickerExists: async (s: string) => ({ ok: true, symbol: s }) }));
vi.mock('@/lib/twin/state-at-add', () => ({ stateAtAdd: async () => ({ signalScore: null, lifecycleStage: null, backingStrength: null }) }));

import { POST } from '@/app/api/watchlist/route';

async function add(body: object) {
  await POST(new NextRequest('http://localhost/api/watchlist', { method: 'POST', body: JSON.stringify(body) }));
  return inserted.at(-1)!.movement_alert_pcts;
}

describe('the move steps saved with a watched name', () => {
  it('are 5, 10, 15 and 20 up and down when none are sent', async () => {
    expect(await add({ symbol: 'NVDA' })).toEqual([-20, -15, -10, -5, 5, 10, 15, 20]);
  });

  it('are the reader’s own when they send a list', async () => {
    expect(await add({ symbol: 'AMD', movementAlertPcts: [10, -5] })).toEqual([-5, 10]);
  });
});
