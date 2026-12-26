/**
 * A holding a person added themselves is priced from their own rows, and from nobody else's. Everything is made up.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { buildContextCard, type ContextCardDeps } from '@/lib/ai/context-card';
import type { SavedGoal } from '@/lib/goal-input';
import { fakeSupabase, type Row } from '@/lib/notifications/__tests__/fake-supabase';
import { visibleText } from '@/lib/notifications/telegram-templates';
import { composeGoalNote, type GoalSet } from '../goal-note';
import { goalCard, ownBar } from '../goal-own-price';
import { readStanding } from '../goal-read';

const NOW = Date.parse('2026-12-23T23:02:00Z');
const DATE = '2026-12-24';
const CLOSE_23 = '2026-12-23T20:30:00+00:00';
const CLOSE_22 = '2026-12-22T20:30:00+00:00';
const goal: SavedGoal = { kind: 'amount', targetValue: 10_000, targetDate: null, startAmount: 0, startDate: DATE, monthlyAddition: 0, additionDay: 1, currency: 'AUD' };

const deps: ContextCardDeps = {
  now: () => NOW,
  rate: async () => 1.5,
  retired: async () => false,
  splits: async (symbols) => Object.fromEntries(symbols.map((symbol) => [symbol, { symbol, splits: [], closes: {}, dividends: [] } as never])),
};

const lot = (user_id: string, symbol: string, quantity = 10): Row => ({ user_id, symbol, quantity, is_active: true, purchase_date: '2026-11-01', created_at: '2026-11-02T00:00:00Z' });
const own = (user_id: string | null, symbol: string, candle_time: string, current_price: number | null): Row => ({ user_id, symbol, candle_time, current_price });
const shared = (symbol: string, candle_time: string, close: number): Row => ({ symbol, candle_time, close, timeframe: '1h', source: 'yfinance' });

/** Two people hold HOWN, which only they added, and Ann also holds HLSX, which everyone's scan covers. */
function database(change: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = {
    profiles: ['ann', 'ben'].map((id) => ({ id, base_currency: 'AUD' })),
    operator_profiles: ['ann', 'ben'].map((user_id) => ({ user_id, cash_available: 100 })),
    portfolio_positions: [lot('ann', 'HLSX'), lot('ann', 'HOWN'), lot('ben', 'HOWN')],
    stock_tickers: ['HLSX', 'HOWN'].map((symbol) => ({ symbol, currency: 'USD', scan_timeframe: '1h' })),
    stock_indicators: [shared('HLSX', CLOSE_23, 100), shared('HLSX', CLOSE_22, 98)],
    // The same stock at two prices, so a total made from the wrong person's row would show.
    portfolio_signal_overlay: [own('ann', 'HOWN', CLOSE_23, 20), own('ann', 'HOWN', CLOSE_22, 19), own('ben', 'HOWN', CLOSE_23, 50), own('ben', 'HOWN', CLOSE_22, 40)],
    ...change,
  };
  return { tables, client: fakeSupabase(tables) as unknown as SupabaseClient };
}
const standing = ({ client }: { client: SupabaseClient }, userId: string, change: Partial<ContextCardDeps> = {}) =>
  readStanding({ client, card: (id) => goalCard(client, id, { ...deps, ...change }) }, userId, goal, DATE, 'yfinance');
/** What the message says for a standing. */
const told = (read: GoalSet['standing']) =>
  visibleText(composeGoalNote({ goal: { state: 'set', kind: 'amount', target: 10_000, currency: 'AUD', by: null, standing: read }, ideas: [], watched: [], held: [], shown: [], date: DATE } as never, 'https://lyra.test', () => null)!.text);

describe('a holding a person added themselves', () => {
  it('counts at the close in their own row, beside the shared prices', async () => {
    const read = await standing(database(), 'ann');
    // A$100 cash, ten HLSX at US$100 and ten HOWN at US$20, at A$1.50 to the dollar: A$1,900 of A$10,000.
    expect(read).toMatchObject({ status: 'no_path', on: '2026-12-23', source: 'Yahoo Finance' });
    expect(read!.progress).toBeCloseTo(19, 5);
    // US$2 a share on one and US$1 on the other.
    expect(read!.dayChange).toBeCloseTo(45, 5);
  });

  it('is never priced from someone else\'s row for the same stock', async () => {
    const both = database();
    expect((await standing(both, 'ben'))!.progress).toBeCloseTo(8.5, 5);
    // Ann's rows go: hers has no price, though Ben's is still there. And the other way about.
    for (const [gone, left, progress] of [['ann', 'ben', 8.5], ['ben', 'ann', 19]] as const) {
      const db = database({ portfolio_signal_overlay: both.tables.portfolio_signal_overlay!.filter((row) => row.user_id !== gone) });
      expect(await standing(db, gone)).toMatchObject({ status: 'no_figure', unpriced: { holdings: 1 } });
      expect((await standing(db, left))!.progress).toBeCloseTo(progress, 5);
    }
    // A row with no owner is nobody's.
    expect(await ownBar(database({ portfolio_signal_overlay: [own(null, 'HOWN', CLOSE_23, 20)] }).client, 'ann', 'HOWN')).toBeNull();
    expect(await ownBar(both.client, '', 'HOWN')).toBeNull();
  });

  it('leaves the shared price in charge of a stock that has one', async () => {
    const db = database();
    db.tables.portfolio_signal_overlay!.push(own('ann', 'HLSX', CLOSE_23, 999));
    expect((await standing(db, 'ann'))!.progress).toBeCloseTo(19, 5);
  });

  it('uses the older day when the two prices closed on different days', async () => {
    const db = database({ portfolio_signal_overlay: [own('ann', 'HOWN', CLOSE_22, 19)] });
    const read = await standing(db, 'ann');
    expect(read).toMatchObject({ on: '2026-12-22', dayChange: null });
    expect(told(read)).toContain('22 Dec');
  });

  it('uses the last close in their rows, never a price from the middle of a day', async () => {
    const db = database({ portfolio_signal_overlay: [own('ann', 'HOWN', '2026-12-23T16:30:00+00:00', 30), own('ann', 'HOWN', CLOSE_22, 19)] });
    expect(await standing(db, 'ann')).toMatchObject({ on: '2026-12-22' });
  });

  it('has no price when its row is old, its currency is not saved or not its own, or its bars are daily', async () => {
    const stock = (change: Row) => ({ stock_tickers: [{ symbol: 'HOWN', currency: 'USD', scan_timeframe: '1h', ...change }] });
    for (const change of [
      { portfolio_signal_overlay: [own('ann', 'HOWN', '2026-12-10T20:30:00+00:00', 20)] },
      { portfolio_signal_overlay: [own('ann', 'HOWN', CLOSE_23, null)] },
      { portfolio_signal_overlay: [] },
      stock({ currency: null }),
      stock({ currency: 'AUD' }),
      stock({ scan_timeframe: '1d' }),
      { stock_tickers: [] },
    ]) {
      expect(await standing(database(change), 'ann'), JSON.stringify(change)).toMatchObject({ status: 'no_figure', difference: null, dayChange: null, unpriced: { holdings: 1, of: 2 } });
    }
  });

  it('is said to be missing by how many, never by name', async () => {
    const none = { portfolio_signal_overlay: [] };
    const ann = told(await standing(database(none), 'ann'));
    expect(ann).toContain('Your total could not be worked out today: Lyra found no closing price for 1 of your 2 holdings.');
    expect(ann).not.toMatch(/HOWN|HLSX/);
    expect(told(await standing(database(none), 'ben'))).toContain('found no closing price for your one holding.');
    expect(told(await standing(database({ ...none, stock_indicators: [] }), 'ann'))).toContain('found no closing price for any of your 2 holdings.');
  });

  it('is not said to be missing when only the share-split check could not be read', async () => {
    const splits = async () => ({});
    for (const userId of ['ann', 'ben']) {
      const read = await standing(database(), userId, { splits });
      expect(read).toBeNull();
      expect(told(read)).toContain('Your total could not be worked out today.');
      expect(told(read)).not.toContain('closing price');
    }
  });

  it('writes nothing, and stays out of the card every other part of Lyra reads', async () => {
    const db = database();
    const before = JSON.stringify(db.tables);
    await standing(db, 'ann');
    expect(JSON.parse(JSON.stringify(db.tables))).toMatchObject(JSON.parse(before));
    const card = await buildContextCard(db.client, 'ann', deps);
    expect(card.holdings!.find(({ symbol }) => symbol === 'HOWN')).toMatchObject({ price: null, value: null });
  });
});
