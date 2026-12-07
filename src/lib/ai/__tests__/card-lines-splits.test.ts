/** A level that a share split made unreadable is explained, and one written after the split is still checked. */
import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cardMessageLines } from '../card-lines';
import { guardProse } from '../guardrails/prose';

type Row = Record<string, unknown>;

const history = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/lib/market/corporate-actions', () => ({ readHoldingActions: async () => history.value }));
vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));

const BEFORE_SPLIT = 'Your NVDA level was set before a share split and is not being checked.';
const SPLIT = { NVDA: { splits: [{ date: '2026-06-10', factor: 10, label: '10-for-1' }], closes: { '2026-05-01': 100 } } };

function database(position: Row): SupabaseClient {
  const tables: Record<string, Row[]> = {
    portfolio_positions: [{ user_id: 'me', is_active: true, symbol: 'NVDA', quantity: 10, average_buy_price: 1000, purchase_date: '2026-05-01', ...position }],
    stock_indicators: [{ symbol: 'NVDA', close: 100, candle_time: new Date(Date.now() - 86_400_000).toISOString() }],
  };
  return {
    from(table: string) {
      let found = [...(tables[table] ?? [])];
      const query = {
        select: () => query,
        eq(column: string, value: unknown) {
          found = found.filter((row) => !(column in row) || row[column] === value);
          return query;
        },
        order: () => query,
        limit: () => query,
        then: (done: (reply: { data: Row[]; error: null }) => unknown) => Promise.resolve({ data: found, error: null }).then(done),
      };
      return query;
    },
  } as unknown as SupabaseClient;
}

const said = async (position: Row, actions: Record<string, unknown> = SPLIT, symbol: string | null = 'NVDA') => {
  history.value = actions;
  return (await cardMessageLines(database(position), 'me', symbol)).join(' ');
};

describe('alert card lines across a share split', () => {
  it('says why a stop from before the split is not checked', async () => {
    const line = await said({ stop_loss_price: 900, created_at: '2026-05-01T00:00:00Z' });
    expect(line).toContain(BEFORE_SPLIT);
    expect(line).not.toContain('at or below your stop');
    expect(guardProse(line, [line]).ok).toBe(true);
    expect(await said({ stop_loss_price: 900, created_at: '2026-05-01T00:00:00Z' }, SPLIT, null)).toBe(BEFORE_SPLIT);
  });

  it('still checks a stop on a record added after the split', async () => {
    const line = await said({ stop_loss_price: 110, created_at: '2026-07-01T00:00:00Z' });
    expect(line).toContain('at or below your stop');
    expect(line).not.toContain('not being checked');
  });

  it('claims no split when the history cannot be read', async () => {
    const line = await said({ stop_loss_price: 900, created_at: '2026-05-01T00:00:00Z' }, {});
    expect(line).toContain('could not be read: NVDA');
    expect(line).not.toContain('set before');
  });

  it('says nothing about levels when none were set', async () => {
    expect(await said({ created_at: '2026-05-01T00:00:00Z' })).not.toMatch(/level/i);
  });
});
