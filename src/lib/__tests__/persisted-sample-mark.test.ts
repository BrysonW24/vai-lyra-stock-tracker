/** The saved (persisted) paper account never marks a position to an authored sample price. */
import { describe, expect, it, vi } from 'vitest';

const signals = vi.hoisted(() => ({ current: [] as Array<{ symbol: string; close: number; sample?: boolean }> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ signals: signals.current }) }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => null }));

import { readPersistedSummary } from '@/lib/trading/paper-account-repo';

function fakeClient(positions: unknown[]) {
  const result = (data: unknown) => ({ data, error: null });
  const chain = (data: unknown) => {
    const c: Record<string, unknown> = {};
    c.select = () => c;
    c.eq = () => c;
    c.order = () => c;
    c.limit = async () => result(data);
    c.then = (resolve: (v: unknown) => unknown) => resolve(result(data));
    return c;
  };
  return {
    from: (table: string) => chain(table === 'paper_positions' ? positions : []),
  } as never;
}

describe('readPersistedSummary with a sample signal', () => {
  it('marks the position at its entry price, not the sample close', async () => {
    signals.current = [{ symbol: 'NVDA', close: 999, sample: true }];
    const summary = await readPersistedSummary(
      fakeClient([{ symbol: 'NVDA', quantity: 10, average_price: 100 }]),
      'u1',
      { id: 'a1', starting_cash: 10000, currency: 'USD' },
    );
    expect(summary?.positions[0].currentPrice).toBe(100);
    expect(summary?.unrealisedPnl).toBe(0);
  });

  it('still marks to a real price', async () => {
    signals.current = [{ symbol: 'NVDA', close: 120 }];
    const summary = await readPersistedSummary(
      fakeClient([{ symbol: 'NVDA', quantity: 10, average_price: 100 }]),
      'u1',
      { id: 'a1', starting_cash: 10000, currency: 'USD' },
    );
    expect(summary?.positions[0].currentPrice).toBe(120);
  });
});
