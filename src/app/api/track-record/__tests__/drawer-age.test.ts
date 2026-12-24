/** The signal drawer quotes the same history as the track record page, so it dates it too. */
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const rows = Array.from({ length: 20 }, (_, i) => ({
  symbol: `N${i}`,
  signal_status: 'strong_setup',
  return_20d: 2,
  return_5d: 1,
  signal_candle_time: `2026-07-${String(i + 1).padStart(2, '0')}T19:00:00Z`,
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    from: (table: string) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        range: (from: number, to: number) => Promise.resolve({ data: rows.slice(from, to + 1), count: rows.length, error: null }),
        maybeSingle: () => Promise.resolve({ data: table === 'stock_tickers' ? { is_active: true } : null, error: null }),
      };
      return chain;
    },
  }),
}));
vi.mock('@/lib/ratelimit', () => ({ rateLimitShared: async () => ({ allowed: true, remaining: 100, retryAfterSec: 0 }) }));
vi.mock('@/lib/live-signals', () => ({ buildLiveSignal: async () => ({ status: 'strong_setup' }) }));

import { GET } from '../../signals/[symbol]/route';

afterEach(() => {
  vi.useRealTimers();
});

describe('GET /api/signals/[symbol] past setups', () => {
  it('says how old the newest of them is', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T01:00:00Z') });
    const res = await GET(new NextRequest('http://localhost/api/signals/NVDA'), { params: Promise.resolve({ symbol: 'NVDA' }) });
    const data = (await res.json()) as { outcome: { summary: string } };
    expect(data.outcome.summary).toContain('Newest of them: 20 Jul 2026, 140 days ago.');
  });
});
