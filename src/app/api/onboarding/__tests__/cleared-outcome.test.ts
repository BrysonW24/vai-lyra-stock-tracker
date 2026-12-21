// A money outcome cleared in setup reaches the saved row as cleared (Lyra-comms, 21 Dec). The route
// writes only what was answered (board row 494), so a missing outcome keeps the saved one and only an
// explicit null clears it.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../route';

const db = vi.hoisted(() => ({ rows: [] as Array<{ table: string; row: Record<string, unknown> }> }));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'test-owner' } } }) },
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      upsert: async (row: Record<string, unknown>) => {
        db.rows.push({ table, row });
        return { error: null };
      },
      update: () => ({ eq: async () => ({ error: null }) }),
    }),
  }),
}));

const submit = (body: unknown) => POST(new NextRequest('http://localhost/api/onboarding', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}));
const savedRow = () => db.rows.find((write) => write.table === 'operator_profiles')?.row;

beforeEach(() => { db.rows.length = 0; });

describe('the money outcome on save', () => {
  it('a cleared outcome (null) is written as cleared', async () => {
    expect((await (await submit({ capital: { primaryOutcome: null } })).json()).ok).toBe(true);
    expect(savedRow()).toHaveProperty('primary_outcome', null);
  });

  it('an outcome left out is not written, so the saved one stays', async () => {
    expect((await (await submit({ capital: { cashAvailable: 5000 } })).json()).ok).toBe(true);
    expect(savedRow()).toHaveProperty('cash_available', 5000);
    expect(savedRow()).not.toHaveProperty('primary_outcome');
  });
});

describe('a money figure on save', () => {
  it.each([
    ['cashAvailable', 'cash_available'],
    ['monthlyContribution', 'monthly_contribution'],
    ['maxPositionSizePct', 'max_position_size_pct'],
    ['defaultTradeAmount', 'default_trade_amount'],
  ])('%s cleared (null) is written as cleared, and no other figure is written', async (figure, column) => {
    expect((await (await submit({ capital: { [figure]: null } })).json()).ok).toBe(true);
    const figures = ['cash_available', 'monthly_contribution', 'max_position_size_pct', 'default_trade_amount'];
    expect(Object.entries(savedRow()!).filter(([name]) => figures.includes(name))).toEqual([[column, null]]);
  });
});
