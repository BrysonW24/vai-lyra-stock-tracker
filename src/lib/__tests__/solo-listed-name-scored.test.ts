/**
 * On Solo, a listed name the sample does not carry (SWKS, TSM...) is scored when its own page asks, so the page
 * cannot deny a score that Updates, which scores every listed name, has already named. A failed read leaves no row.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const live = vi.hoisted(() => ({ fail: false }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => null }));
vi.mock('@/lib/live-signals', () => ({
  applyLiveSignals: async (signals: { symbol: string; score: number }[]) =>
    signals.map((row) => (row.symbol === 'SWKS' ? (live.fail ? { ...row, sample: true } : { ...row, score: 95, scoredOn: 'daily' }) : row)),
}));

import { getDashboardData } from '@/lib/data';
import { demoDashboardData } from '@/lib/demo-data';

beforeEach(() => { live.fail = false; vi.stubGlobal('fetch', async () => { throw new Error('offline'); }); });

describe('Solo: a listed name outside the sample', () => {
  it('has a scored row when its own page asks for it', async () => {
    const swks = demoDashboardData.signals.some((row) => row.symbol === 'SWKS');
    expect(swks).toBe(false);
    const data = await getDashboardData({ symbol: 'SWKS', receive: () => {} });
    expect(data.signals.find((row) => row.symbol === 'SWKS')?.score).toBe(95);
  });

  it('leaves no row, not a sample one, when its price cannot be read', async () => {
    live.fail = true;
    const data = await getDashboardData({ symbol: 'SWKS', receive: () => {} });
    expect(data.signals.find((row) => row.symbol === 'SWKS')).toBeUndefined();
  });

  it('adds nothing for a name that is not on the listed catalogue, or on any other page', async () => {
    expect((await getDashboardData({ symbol: 'ZZZZ', receive: () => {} })).signals.some((row) => row.symbol === 'ZZZZ')).toBe(false);
    expect((await getDashboardData()).signals.some((row) => row.symbol === 'SWKS')).toBe(false);
  });
});
