/** A holding typed before a share split reaches the card, and so the model, in today's shares or not at all. */
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildContextCard, type ContextCardDeps } from '../context-card';
import { renderContextCard, withoutSplitDoubt } from '../card-grounding';
import { buildSoloDeviceGrounding } from '../chat-context';
import { demoDashboardData } from '@/lib/demo-data';

type Row = Record<string, unknown>;

const NOW = Date.parse('2026-12-07T00:00:00Z');

function database(tables: Record<string, Row[]>): SupabaseClient {
  return {
    from(table: string) {
      const query = {
        select: () => query,
        eq(column: string, value: unknown) {
          found = found.filter((row) => row[column] === value);
          return query;
        },
        order: () => query,
        limit: () => query,
        then: (done: (reply: { data: Row[]; error: null }) => unknown) => Promise.resolve({ data: found, error: null }).then(done),
      };
      let found = [...(tables[table] ?? [])];
      return query;
    },
  } as unknown as SupabaseClient;
}

const lot = (symbol: string, extra: Row) => ({ user_id: 'me', is_active: true, symbol, quantity: 10, ...extra });
const close = (symbol: string, value: number, day = '2026-12-04') => ({ symbol, close: value, candle_time: `${day}T21:00:00Z` });

// Bought 10 at US$1,000, then a 10-for-1 split: 100 shares, and the day's restated close is US$100.
const TABLES: Record<string, Row[]> = {
  profiles: [{ id: 'me', base_currency: 'USD' }],
  operator_profiles: [{ user_id: 'me', cash_available: 0, max_position_size_pct: 60, goal_target_amount: 100_000 }],
  portfolio_positions: [lot('NVDA', { average_buy_price: 1000, purchase_date: '2026-05-01', stop_loss_price: 900 }), lot('AMD', { average_buy_price: 100, purchase_date: '2026-05-01' })],
  stock_indicators: [close('NVDA', 100), close('AMD', 100)],
};

const history = (day: string, closes: Record<string, number> = { '2026-05-01': 100 }) => ({ splits: [{ date: day, factor: 10, label: '10-for-1' }], closes });
const none = { splits: [], closes: {} };
const deps = (splits: Record<string, unknown>): ContextCardDeps => ({
  now: () => NOW,
  rate: async () => 1,
  retired: async () => false,
  splits: async () => splits as never,
});

describe('the context card and share splits', () => {
  it('counts a pre-split holding in new shares, so its weight and the max-weight rule are right', async () => {
    const card = await buildContextCard(database(TABLES), 'me', deps({ NVDA: history('2026-06-10'), AMD: none }));
    expect(card.holdings![0]).toMatchObject({ symbol: 'NVDA', quantity: 100, value: 10_000, weightPct: 90.91, split: 'converted' });
    expect(card.openRules).toContainEqual({ symbol: 'NVDA', kind: 'max_weight', value: 60 });
    // The old-share stop of US$900 is not read against a US$100 price.
    expect(card.holdings![0]).toMatchObject({ stop: null, plan: 'unpriced' });
    expect(card.openRules!.filter((rule) => rule.kind === 'stop')).toEqual([]);
    expect(renderContextCard(card)).toContain('counted in shares after a split');
  });

  it.each([
    ['the split history cannot be read', { AMD: none }, 'unchecked'],
    ['the record does not say which side of the split it is', { NVDA: history('2026-06-10', {}), AMD: none }, 'unclear'],
    ['the only close is from before the split', { NVDA: history('2026-12-05'), AMD: none }, 'unchecked'],
  ])('gives no value, weight or limit when %s', async (_why, splits, split) => {
    const card = await buildContextCard(database(TABLES), 'me', deps(splits));
    expect(card.holdings![0]).toMatchObject({ symbol: 'NVDA', value: null, weightPct: null, split });
    expect(card.holdings![1].weightPct).toBeNull();
    expect(card.openRules!.filter((rule) => rule.kind === 'max_weight')).toEqual([]);
    expect(card.goal).toMatchObject({ current: null });
    const said = renderContextCard(card);
    expect(said).toContain('may not account for a share split');
    expect(said).not.toContain('$900');

    const scan = withoutSplitDoubt({ ...demoDashboardData, portfolio: [{ ...demoDashboardData.portfolio[0], symbol: 'NVDA' }] }, card);
    expect(scan.portfolio[0].marketValue).toBeNaN();
    expect(scan.portfolio[0].portfolioWeight).toBeNaN();
  });

  it('says the same for a no-account book that could not be read across a split', () => {
    const signal = demoDashboardData.signals[0];
    const other = demoDashboardData.signals[1];
    const said = buildSoloDeviceGrounding(
      { holdings: [{ symbol: signal.symbol, quantity: 10, averageBuyPrice: 1000, split: 'unclear' }, { symbol: other.symbol, quantity: 1, averageBuyPrice: 1 }], watchlist: [] },
      demoDashboardData,
    );
    expect(said).toContain(`The value of ${signal.symbol} may not account for a share split`);
    expect(said).toContain('may not account for a share split, so no value');
    expect(said).not.toMatch(/weight \d/);
  });
});
