import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildContextCard, type ContextCardDeps } from '../context-card';

type Row = Record<string, unknown>;

const NOW = Date.parse('2026-12-07T00:00:00Z');
const ME = 'me';

/** A database that honours `eq`, so a query that forgets the reader's id would see a stranger's rows. */
function database(tables: Record<string, Row[]>, failing: string[] = []): SupabaseClient {
  return {
    from(table: string) {
      let found = [...(tables[table] ?? [])];
      const query = {
        select: () => query,
        eq(column: string, value: unknown) {
          found = found.filter((row) => row[column] === value);
          return query;
        },
        order: () => query,
        limit: () => query,
        then: (done: (reply: { data: Row[] | null; error: unknown }) => unknown) =>
          Promise.resolve(failing.includes(table) ? { data: null, error: { message: 'down' } } : { data: found, error: null }).then(done),
      };
      return query;
    },
  } as unknown as SupabaseClient;
}

/** A split history that was read and holds nothing. */
const noSplits: ContextCardDeps['splits'] = async (symbols) =>
  Object.fromEntries(symbols.map((symbol) => [symbol, { symbol, splits: [], closes: {}, dividends: [] } as never]));

const deps: ContextCardDeps = { now: () => NOW, rate: async () => 1.5, retired: async (symbol) => symbol === 'ANSS', splits: noSplits };

const lot = (symbol: string, quantity: number, extra: Row = {}) => ({ user_id: ME, is_active: true, symbol, quantity, ...extra });
const close = (symbol: string, value: number, day = '2026-12-04') => ({ symbol, close: value, candle_time: `${day}T21:00:00Z` });

const TABLES: Record<string, Row[]> = {
  profiles: [{ id: ME, base_currency: 'AUD' }],
  operator_profiles: [{ user_id: ME, cash_available: 1000, max_position_size_pct: 50, goal_target_amount: 10_000, monthly_contribution: 200 }],
  user_alert_preferences: [{ user_id: ME, timezone: 'Australia/Sydney' }],
  portfolio_positions: [
    lot('NVDA', 10, { stop_loss_price: 90 }),
    lot('NVDA', 10, { stop_loss_price: 95, take_profit_price: 200 }),
    lot('CBA.AX', 10),
    { ...lot('TSLA', 99), user_id: 'someone-else' },
  ],
  watchlist_items: [{ user_id: ME, is_active: true, symbol: 'TSM', target_price: 150, target_signal_score: 75, alert_enabled: true }],
  stock_indicators: [close('NVDA', 100), close('CBA.AX', 100)],
  notification_events: [{ user_id: ME, type: 'daily_digest', title: 'Your morning', created_at: '2026-12-06T21:00:00Z' }],
  content_feedback: [{ user_id: ME, rating: 'up', created_at: '2026-12-06T22:00:00Z' }],
};

describe('buildContextCard', () => {
  it('values the book in the reader currency, merges lots and reads their plan', async () => {
    const card = await buildContextCard(database(TABLES), ME, deps);
    const [nvda, cba] = card.holdings!;
    // 20 NVDA at US$100 and 1.5 = 3,000; 10 CBA at A$100 = 1,000.
    expect(nvda).toMatchObject({ symbol: 'NVDA', quantity: 20, value: 3000, weightPct: 75, stop: 95, target: 200, plan: 'inside' });
    expect(cba).toMatchObject({ value: 1000, weightPct: 25, plan: 'no_plan' });
    expect(card.goal).toEqual({ target: 10_000, current: 5000, toGo: 5000, progressPct: 50, monthlyContribution: 200 });
    expect(card.openRules).toContainEqual({ symbol: 'NVDA', kind: 'max_weight', value: 50 });
    expect(card.openRules).toContainEqual({ symbol: 'TSM', kind: 'watch_price', value: 150 });
    expect(card.follows.watch).toEqual(['TSM']);
    expect(card.timeZone).toBe('Australia/Sydney');
    expect(card.messages).toHaveLength(1);
    expect(card.ratings).toEqual([{ rating: 'up', at: '2026-12-06T22:00:00Z' }]);
    expect(card.unread).toEqual([]);
  });

  it("never shows another reader's rows", async () => {
    const card = await buildContextCard(database(TABLES), ME, deps);
    expect(card.holdings!.map((holding) => holding.symbol)).not.toContain('TSLA');
  });

  it('gives no weights or goal standing when one holding cannot be priced', async () => {
    const tables = { ...TABLES, stock_indicators: [close('NVDA', 100), close('CBA.AX', 100, '2026-11-01')] };
    const card = await buildContextCard(database(tables), ME, deps);
    expect(card.holdings!.map((holding) => holding.weightPct)).toEqual([null, null]);
    expect(card.goal).toMatchObject({ target: 10_000, current: null, progressPct: null });
  });

  it('does not price a retired symbol', async () => {
    const tables = { ...TABLES, portfolio_positions: [lot('ANSS', 1)], stock_indicators: [close('ANSS', 10)] };
    const card = await buildContextCard(database(tables), ME, deps);
    expect(card.holdings![0]).toMatchObject({ price: null, value: null });
  });

  it('says unread, not empty, when a table cannot be read', async () => {
    const card = await buildContextCard(database(TABLES, ['portfolio_positions']), ME, deps);
    expect(card.holdings).toBeNull();
    expect(card.openRules).toBeNull();
    expect(card.unread).toContain('holdings');
  });
});
