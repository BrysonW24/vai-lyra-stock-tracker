/**
 * A figure and the day printed beside it are from one read. The stored scan can be a session behind the live read: its
 * price then sat under the live read's day, so Thursday's value read as Friday's. The clock is Saturday noon in Sydney.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SignalRow } from '@/types/scanner';

const THURSDAY = '2026-12-17T20:30:00Z';
const FRIDAY = '2026-12-18T20:30:00Z';
const tables: Record<string, unknown[]> = {};
const live = vi.hoisted(() => ({ row: null as object | null }));

function query(table: string) {
  const chain: Record<string, unknown> = {
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve({ data: tables[table] ?? [], error: null }).then(resolve, reject),
  };
  for (const method of ['select', 'eq', 'in', 'order', 'limit']) chain[method] = () => chain;
  return chain;
}
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) }, from: (table: string) => query(table) }),
}));
vi.mock('@/lib/live-signals', () => ({ applyLiveSignals: async (signals: object[]) => signals.map((signal) => ({ ...signal, ...live.row })) }));
vi.mock('@/lib/market/corporate-actions', () => ({ readHoldingActions: async () => ({}), readActions: async () => ({ splits: [] }) }));
const lookupMarketQuote = vi.fn();
vi.mock('@/lib/market/quote', () => ({ lookupMarketQuote: (symbol: string) => lookupMarketQuote(symbol) }));

import { getDashboardData } from '@/lib/data';
import { dayMove } from '@/lib/day-move';
import { dayOfMove } from '@/lib/home-words';

const overlay = (candle_time: string, extra: object = {}) => ({
  symbol: 'NWRB', position_id: 'lot', candle_time, current_price: 110, market_value: 1100, unrealised_pl: 100, unrealised_pl_pct: 10, portfolio_weight_pct: 100,
  signal_score: 60, signal_status: 'watchlist_setup', action_state: 'watch', explanation: null, ...extra,
});
/** The live read of Friday's close. */
const FRIDAY_READ = { close: 120, priceDay: '2026-12-18', priceFinal: true, priceChange1d: 3, lastUpdated: '2026-12-19T00:55:00Z' };
/** The name is on the scan list, so it has a shared signal. */
const scanned = () => {
  tables.stock_tickers = [{ symbol: 'NWRB', company_name: 'NWRB', is_active: true, scan_timeframe: '1h', stock_signals: [{ symbol: 'NWRB', timeframe: '1h', candle_time: THURSDAY, signal_score: 60, signal_type: 'momentum_recovery_v1', signal_status: 'watchlist_setup', raw_payload: { close: 110 } }] }];
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-19T01:00:00Z'), toFake: ['Date'] });
  for (const key of Object.keys(tables)) delete tables[key];
  live.row = null;
  lookupMarketQuote.mockReset().mockResolvedValue({ valid: false, price: null, currency: null });
  tables.portfolio_positions = [{ id: 'lot', symbol: 'NWRB', quantity: 10, average_buy_price: 100, brokerage_fee: 0, purchase_date: null, notes: null, is_active: true }];
});
afterEach(() => void vi.useRealTimers());

const book = async () => {
  const data = await getDashboardData();
  const holding = data.portfolio[0]!;
  const move = dayMove('NWRB', { signal: data.signals.find((signal: SignalRow) => signal.symbol === 'NWRB'), holding });
  return { holding, day: move && dayOfMove(move.day) };
};

describe("a holding's value and the day of its move", () => {
  it("is valued at Friday's close when the last scan stored is Thursday's", async () => {
    scanned();
    live.row = FRIDAY_READ;
    tables.portfolio_signal_overlay = [overlay(THURSDAY)];
    const { holding, day } = await book();
    expect(day).toBe('on Friday');
    expect(holding).toMatchObject({ currentPrice: 120, marketValue: 1200, unrealisedPnl: 200, unrealisedPnlPercent: 20, portfolioWeight: 100, priceBarDay: '2026-12-18', priceFinal: true });
    // The score is still the scan's: only the price is replaced.
    expect(holding.signalScore).toBe(60);
  });

  it("keeps the scan's own figures when it is from the same day, or when the live read gave no day", async () => {
    scanned();
    live.row = FRIDAY_READ;
    tables.portfolio_signal_overlay = [overlay(FRIDAY)];
    expect((await book()).holding).toMatchObject({ currentPrice: 110, marketValue: 1100, unrealisedPnl: 100, priceAsOf: FRIDAY });
    live.row = null;
    tables.portfolio_signal_overlay = [overlay(THURSDAY)];
    expect((await book()).holding).toMatchObject({ currentPrice: 110, marketValue: 1100, unrealisedPnl: 100, priceAsOf: THURSDAY });
  });
});

describe('a name added by hand, with no shared signal', () => {
  const quote = (asOf: string) => ({ valid: true, price: 120, currency: 'USD', changePercent: 1.5, asOf });

  it("is valued from the quote when that is a day newer than its scan, and its move is on the quote's day", async () => {
    tables.portfolio_signal_overlay = [overlay(THURSDAY)];
    lookupMarketQuote.mockResolvedValue(quote('2026-12-18T21:00:00Z'));
    const { holding, day } = await book();
    expect(holding).toMatchObject({ currentPrice: 120, marketValue: 1200, priceAsOf: '2026-12-18T21:00:00Z' });
    expect(day).toBe('on Friday');
  });

  it("names the quote's day for the move even where the price is the scan's", async () => {
    tables.portfolio_signal_overlay = [overlay(FRIDAY)];
    lookupMarketQuote.mockResolvedValue(quote('2026-12-17T21:00:00Z'));
    const { holding, day } = await book();
    expect(holding).toMatchObject({ currentPrice: 110, priceAsOf: FRIDAY });
    expect(day).toBe('on Thursday');
  });
});

describe('a watched name and its level', () => {
  const watch = (candle_time: string) => {
    scanned();
    live.row = FRIDAY_READ;
    tables.watchlist_items = [{ id: 'w1', symbol: 'NWRB', target_price: 100, target_price_set_at: '2026-12-01T00:00:00Z', created_at: '2026-12-01T00:00:00Z', target_signal_score: 60, is_active: true }];
    tables.watchlist_signal_overlay = [{ watchlist_item_id: 'w1', symbol: 'NWRB', candle_time, created_at: candle_time, current_price: 99, distance_to_target_price_pct: -1, signal_score: 60, signal_status: 'watchlist_setup', watchlist_trigger_state: 'triggered', explanation: null }];
  };

  it("measures the gap from Friday's close when the last scan stored is Thursday's, and drops a hit that no longer holds", async () => {
    watch(THURSDAY);
    const [row] = (await getDashboardData()).watchlist;
    expect(row).toMatchObject({ currentPrice: 120, distanceToTarget: 20, triggerState: 'not_ready', priceBarDay: '2026-12-18' });
    expect(row!.moveDay).toBeUndefined();
  });

  it("keeps the scan's gap and state when it is from the same day", async () => {
    watch(FRIDAY);
    const [row] = (await getDashboardData()).watchlist;
    expect(row).toMatchObject({ currentPrice: 99, distanceToTarget: -1, triggerState: 'triggered', priceAsOf: FRIDAY, moveDay: { priceDay: '2026-12-18' } });
  });
});
