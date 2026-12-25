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
/** Friday came with no close, so the live read still stops at Thursday's. */
const THURSDAY_READ = { ...FRIDAY_READ, close: 104, priceDay: '2026-12-17' };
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

  it("is valued at the close its move is from when the scan is from earlier the same day", async () => {
    scanned();
    live.row = FRIDAY_READ;
    tables.portfolio_signal_overlay = [overlay('2026-12-18T15:30:00Z')];
    const { holding, day } = await book();
    expect(day).toBe('on Friday');
    expect(holding).toMatchObject({ currentPrice: 120, marketValue: 1200, unrealisedPnl: 200, unrealisedPnlPercent: 20, priceAsOf: FRIDAY_READ.lastUpdated, priceBarDay: '2026-12-18', priceFinal: true });
    expect(holding.signalScore).toBe(60);
  });

  it('takes price and move from one read while the session is open, and says it is', async () => {
    vi.setSystemTime(new Date('2026-12-18T17:00:00Z'));
    scanned();
    live.row = { ...FRIDAY_READ, priceFinal: false, lastUpdated: '2026-12-18T16:58:00Z' };
    tables.portfolio_signal_overlay = [overlay('2026-12-18T15:30:00Z')];
    expect((await book()).holding).toMatchObject({ currentPrice: 120, marketValue: 1200, priceAsOf: '2026-12-18T16:58:00Z', priceFinal: false });
  });

  it("keeps the scan's newer price when the live read is a day behind it, and the move keeps its own day", async () => {
    scanned();
    live.row = THURSDAY_READ;
    tables.portfolio_signal_overlay = [overlay(FRIDAY)];
    const { holding, day } = await book();
    expect(day).toBe('on Thursday');
    expect(holding).toMatchObject({ currentPrice: 110, marketValue: 1100, unrealisedPnl: 100, priceAsOf: FRIDAY });
    expect(holding.priceBarDay).toBeUndefined();
  });

  it("values each lot at the newest price, whichever day that lot was last scanned", async () => {
    scanned();
    live.row = THURSDAY_READ;
    tables.portfolio_positions!.push({ ...tables.portfolio_positions![0]!, id: 'older', quantity: 2 });
    tables.portfolio_signal_overlay = [overlay(FRIDAY), overlay(THURSDAY, { position_id: 'older', current_price: 90, market_value: 180 })];
    const lots = (await getDashboardData()).portfolio;
    expect(lots.map((lot) => [lot.id, lot.currentPrice, lot.marketValue])).toEqual([['lot', 110, 1100], ['older', 110, 220]]);
  });

  it("keeps the scan's own figures when the live read gave no day", async () => {
    scanned();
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

  it('is valued from the quote its move is on when the scan is from earlier the same day', async () => {
    tables.portfolio_signal_overlay = [overlay('2026-12-18T15:30:00Z')];
    lookupMarketQuote.mockResolvedValue(quote('2026-12-18T21:00:00Z'));
    const { holding, day } = await book();
    expect(holding).toMatchObject({ currentPrice: 120, marketValue: 1200, priceAsOf: '2026-12-18T21:00:00Z' });
    expect(holding.moveDay).toBeUndefined();
    expect(day).toBe('on Friday');
  });

  it("names the quote's day for the move even where the price is the scan's", async () => {
    tables.portfolio_signal_overlay = [overlay(FRIDAY)];
    lookupMarketQuote.mockResolvedValue(quote('2026-12-17T21:00:00Z'));
    const { holding, day } = await book();
    expect(holding).toMatchObject({ currentPrice: 110, priceAsOf: FRIDAY });
    expect(day).toBe('on Thursday');
  });

  it('keeps the scan price, with no move, when there is no quote', async () => {
    tables.portfolio_signal_overlay = [overlay(FRIDAY)];
    const { holding, day } = await book();
    expect(holding).toMatchObject({ currentPrice: 110, priceAsOf: FRIDAY, dayChangePct: null });
    expect(day).toBeNull();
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

  it('measures the gap from the close its move is from when the scan is from earlier the same day', async () => {
    for (const [close, gap, state] of [[120, 20, 'not_ready'], [104, 4, 'approaching'], [98, -2, 'triggered']] as const) {
      watch('2026-12-18T15:30:00Z');
      live.row = { ...FRIDAY_READ, close };
      const [row] = (await getDashboardData()).watchlist;
      expect(row).toMatchObject({ currentPrice: close, dayChangePct: 3, distanceToTarget: gap, triggerState: state, priceAsOf: FRIDAY_READ.lastUpdated, priceBarDay: '2026-12-18' });
      expect(row!.moveDay).toBeUndefined();
    }
  });

  it("takes a hand-added name's price, move and day from its quote, not from its scan", async () => {
    watch('2026-12-18T15:30:00Z');
    delete tables.stock_tickers;
    lookupMarketQuote.mockResolvedValue({ valid: true, price: 104, currency: 'USD', changePercent: 1.5, asOf: '2026-12-18T21:00:00Z' });
    expect((await getDashboardData()).watchlist[0]).toMatchObject({ currentPrice: 104, dayChangePct: 1.5, distanceToTarget: 4, triggerState: 'approaching', priceAsOf: '2026-12-18T21:00:00Z' });
  });

  it("keeps a hit Friday's scan found when the live read or the quote still has Thursday's price", async () => {
    for (const byHand of [false, true]) {
      watch(FRIDAY);
      Object.assign(tables.watchlist_signal_overlay![0]!, { current_price: 98, distance_to_target_price_pct: -2 });
      live.row = THURSDAY_READ;
      if (byHand) delete tables.stock_tickers;
      lookupMarketQuote.mockResolvedValue({ valid: true, price: 104, currency: 'USD', changePercent: 3, asOf: '2026-12-17T21:00:00Z' });
      const [row] = (await getDashboardData()).watchlist;
      expect(row).toMatchObject({ currentPrice: 98, distanceToTarget: -2, triggerState: 'triggered', priceAsOf: FRIDAY, dayChangePct: 3 });
      expect(dayOfMove({ symbol: 'NWRB', ...row!.moveDay })).toBe('on Thursday');
    }
  });

  it('never adds a hit the scan has not found, nor calls a price below the level approaching', async () => {
    watch('2026-12-18T15:30:00Z');
    Object.assign(tables.watchlist_signal_overlay![0]!, { current_price: 104, distance_to_target_price_pct: 4, watchlist_trigger_state: 'approaching' });
    live.row = { ...FRIDAY_READ, close: 98 };
    expect((await getDashboardData()).watchlist[0]).toMatchObject({ distanceToTarget: -2, triggerState: 'not_ready' });
  });

  it("keeps the scan's gap and state when the live read gave no day", async () => {
    watch(FRIDAY);
    live.row = null;
    expect((await getDashboardData()).watchlist[0]).toMatchObject({ currentPrice: 99, distanceToTarget: -1, triggerState: 'triggered', priceAsOf: FRIDAY });
  });
});
