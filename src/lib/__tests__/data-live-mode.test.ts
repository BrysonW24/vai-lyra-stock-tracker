/**
 * Live mode (Supabase configured) must never show the authored sample book. A failed read is
 * "data unavailable"; a holding outside the scanned universe is priced from a live quote and
 * labelled as price only, never valued at the user's own buy price.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Result = { data: unknown; error: unknown };
const tables: Record<string, Result> = {};
let userResult: { data: { user: { id: string } | null }; error: unknown };
const recomputed = vi.hoisted(() => ({ score: null as number | null, daily: false }));

function query(table: string) {
  const result = () => tables[table] ?? { data: [], error: null };
  const chain: Record<string, unknown> = {
    then: (resolve: (value: Result) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result()).then(resolve, reject),
  };
  for (const method of ['select', 'eq', 'in', 'order', 'limit']) chain[method] = () => chain;
  return chain;
}

/** The request's cookies; `outside` is a caller with no request, such as a nightly job. */
const jar = vi.hoisted(() => ({ cookies: {} as Record<string, string>, outside: false }));
vi.mock('next/headers', () => ({
  cookies: async () => {
    if (jar.outside) throw new Error('called outside a request scope');
    return { get: (name: string) => (name in jar.cookies ? { value: jar.cookies[name] } : undefined) };
  },
}));
const createSupabaseServerClient = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: () => createSupabaseServerClient() }));
vi.mock('@/lib/live-signals', () => ({ applyLiveSignals: async (signals: { score: number }[]) =>
  recomputed.score == null ? signals : signals.map((signal) => ({ ...signal, score: recomputed.score, ...(recomputed.daily ? { scoredOn: 'daily', scoreDelta: 9 } : {}) })) }));
const lookupMarketQuote = vi.fn();
const readActions = vi.fn(async (_symbol: string): Promise<unknown> => ({ splits: [] }));
vi.mock('@/lib/market/corporate-actions', () => ({ readHoldingActions: async () => ({}), readActions: (symbol: string) => readActions(symbol) }));
vi.mock('@/lib/market/quote', () => ({ lookupMarketQuote: (symbol: string) => lookupMarketQuote(symbol) }));

import { getDashboardData } from '@/lib/data';

const position = {
  id: 'p1',
  symbol: 'CBA.AX',
  quantity: 10,
  average_buy_price: 100,
  brokerage_fee: 0,
  purchase_date: null,
  notes: null,
  is_active: true,
};

beforeEach(() => {
  recomputed.score = null;
  recomputed.daily = false;
  jar.cookies = {};
  jar.outside = false;
  for (const key of Object.keys(tables)) delete tables[key];
  userResult = { data: { user: { id: 'u1' } }, error: null };
  createSupabaseServerClient.mockReset().mockResolvedValue({
    auth: { getUser: async () => userResult },
    from: (table: string) => query(table),
  });
  lookupMarketQuote.mockReset().mockResolvedValue({ valid: false, price: null, currency: null });
});

describe('who is reading, in live mode', () => {
  const nobody = { data: { user: null }, error: null };

  it('marks a visitor on Look around, whose market figures are real and whose portfolio is empty', async () => {
    userResult = nobody;
    jar.cookies = { lyra_demo: '1' };
    const data = await getDashboardData();
    expect(data).toMatchObject({ lookAround: true, generatedFrom: 'supabase', mode: 'supabase', portfolio: [] });
    expect(data.unavailable).toBeUndefined();
  });

  it('marks a visitor when the session read says there is no session, as Production answers', async () => {
    userResult = { data: { user: null }, error: { name: 'AuthSessionMissingError', status: 400 } };
    jar.cookies = { lyra_demo: '1' };
    expect((await getDashboardData()).lookAround).toBe(true);
  });

  it.each([
    ['rate limited', { name: 'AuthApiError', status: 429 }],
    ['refused', { name: 'AuthApiError', status: 401 }],
    ['forbidden', { name: 'AuthApiError', status: 403 }],
    ['a refresh that was refused', { name: 'AuthApiError', status: 400, code: 'refresh_token_not_found' }],
    ['an error with no name', { message: 'unexpected' }],
  ])('does not mark a reader whose session could not be read (%s), even with the Look around cookie', async (_why, error) => {
    userResult = { data: { user: null }, error };
    jar.cookies = { lyra_demo: '1' };
    const data = await getDashboardData();
    expect(data.lookAround).toBeUndefined();
    expect(data.portfolio).toEqual([]);
  });

  it('does not mark an account whose browser still has the cookie from an earlier look around', async () => {
    jar.cookies = { lyra_demo: '1' };
    expect((await getDashboardData()).lookAround).toBeUndefined();
  });

  it('does not mark a reader with no account who is not on Look around, nor a job with no request', async () => {
    userResult = nobody;
    expect((await getDashboardData()).lookAround).toBeUndefined();
    jar.outside = true;
    const job = await getDashboardData();
    expect(job.lookAround).toBeUndefined();
    expect(job.unavailable).toBeUndefined();
  });
});

function expectUnavailable(data: Awaited<ReturnType<typeof getDashboardData>>) {
  expect(data.unavailable).toBe(true);
  expect(data.generatedFrom).toBe('supabase');
  expect(data.mode).toBe('supabase');
  expect(data.portfolio).toEqual([]);
  expect(data.watchlist).toEqual([]);
  expect(data.signals).toEqual([]);
  expect(data.alerts).toEqual([]);
}

describe('getDashboardData in live mode', () => {
  it.each(['stock_tickers', 'stock_scanner_runs', 'stock_alerts', 'portfolio_positions', 'watchlist_items', 'portfolio_signal_overlay', 'watchlist_signal_overlay'])(
    'reports data unavailable, not the sample book, when the %s read fails',
    async (table) => {
      tables[table] = { data: null, error: { message: 'paused' } };
      expectUnavailable(await getDashboardData());
    },
  );

  it('reports data unavailable when the client throws', async () => {
    createSupabaseServerClient.mockResolvedValue({
      auth: {
        getUser: async () => {
          throw new Error('fetch failed');
        },
      },
    });
    expectUnavailable(await getDashboardData());
  });

  it('reports data unavailable when the auth server cannot be reached', async () => {
    userResult = { data: { user: null }, error: { name: 'AuthRetryableFetchError' } };
    expectUnavailable(await getDashboardData());
  });

  it('reports data unavailable, never an empty portfolio, when the sign-in check was turned away for too many requests', async () => {
    userResult = { data: { user: null }, error: { name: 'AuthApiError', status: 429 } };
    expectUnavailable(await getDashboardData());
  });

  it('is an honest empty portfolio and watchlist when every read worked and found nothing', async () => {
    const data = await getDashboardData();
    expect(data.unavailable).toBeUndefined();
    expect(data.portfolio).toEqual([]);
    expect(data.watchlist).toEqual([]);
  });

  it('never borrows sample rows for an empty database', async () => {
    const data = await getDashboardData();
    expect(data.unavailable).toBeFalsy();
    expect(data.tickers).toEqual([]);
    expect(data.scoreHistory).toEqual([]);
    expect(data.latestRun.status).toBe('skipped');
    expect(data.latestRun.tickersScanned).toBe(0);
  });

  it('prices a holding outside the scanned universe from a live quote, in its own currency', async () => {
    tables.portfolio_positions = { data: [position], error: null };
    lookupMarketQuote.mockResolvedValue({ valid: true, price: 120, currency: 'AUD' });
    const [holding] = (await getDashboardData()).portfolio;
    expect(holding).toMatchObject({
      symbol: 'CBA.AX',
      scanned: false,
      currentPrice: 120,
      marketValue: 1200,
      unrealisedPnl: 200,
      unrealisedPnlPercent: 20,
      currency: 'AUD',
      suggestedAction: 'Price only',
    });
  });

  // Home's book move was blank for any account holding a name outside the scan list: the quote that priced it
  // carried the day's change, and the holding dropped it (24 Dec).
  it("keeps the day's change the quote carried for a holding outside the scan, and null when it carried none", async () => {
    tables.portfolio_positions = { data: [position], error: null };
    lookupMarketQuote.mockResolvedValue({ valid: true, price: 120, currency: 'AUD', changePercent: -1.5, asOf: '2026-12-23T05:10:00.000Z' });
    expect((await getDashboardData()).portfolio[0].dayChangePct).toBe(-1.5);
    // The quote's own time comes with it, so the move can name its day.
    expect((await getDashboardData()).portfolio[0].priceAsOf).toBe('2026-12-23T05:10:00.000Z');
    lookupMarketQuote.mockResolvedValue({ valid: true, price: 120, currency: 'AUD' });
    expect((await getDashboardData()).portfolio[0].dayChangePct).toBeNull();
  });

  it('leaves the move of a scanned signal that stored no day change not known, and keeps a stored flat day', async () => {
    const row = (raw_payload: object) => ({ symbol: 'CBA.AX', company_name: 'CBA', is_active: true, scan_timeframe: '1h',
      stock_signals: [{ symbol: 'CBA.AX', timeframe: '1h', candle_time: new Date().toISOString(), signal_score: 61, signal_type: 'momentum_recovery_v1', signal_status: 'watchlist_setup', raw_payload }] });
    tables.stock_tickers = { data: [row({ close: 120 })], error: null };
    expect((await getDashboardData()).signals.find((signal) => signal.symbol === 'CBA.AX')?.priceChange1d).toBeNaN();
    tables.stock_tickers = { data: [row({ close: 120, price_change_1d: 0 })], error: null };
    expect((await getDashboardData()).signals.find((signal) => signal.symbol === 'CBA.AX')?.priceChange1d).toBe(0);
  });

  it('shows no price and no P/L, never a flat 0%, when there is no quote either', async () => {
    tables.portfolio_positions = { data: [position], error: null };
    const [holding] = (await getDashboardData()).portfolio;
    expect(holding.scanned).toBe(false);
    expect(holding.currentPrice).toBeNaN();
    expect(holding.unrealisedPnl).toBeNaN();
    expect(holding.unrealisedPnlPercent).toBeNaN();
    expect(holding.currency).toBe('AUD');
  });

  const scoredOverlay = (candle_time: string) => ({
    symbol: 'CBA.AX',
    candle_time,
    current_price: 130,
    signal_score: 72,
    signal_status: 'watchlist_setup',
    action_state: 'watch',
    explanation: { readings: { rsi_14: 44, macd_state: 'improving', score_delta: 5 } },
  });

  it('shows the score the worker kept for a name added by hand', async () => {
    tables.portfolio_positions = { data: [position], error: null };
    tables.portfolio_signal_overlay = { data: [scoredOverlay(new Date().toISOString())], error: null };
    const [holding] = (await getDashboardData()).portfolio;
    expect(holding).toMatchObject({ scanned: true, currentPrice: 130, signalScore: 72, hourlyScore: true, scoreDelta: 5, rsi: 44, macdState: 'improving' });
  });

  it("leaves out a daily score's change beside the scan's hourly score, and keeps one on the same prices", async () => {
    const now = new Date().toISOString();
    tables.stock_tickers = { data: [{ symbol: 'CBA.AX', company_name: 'CBA', is_active: true, scan_timeframe: '1h', stock_signals: [{ symbol: 'CBA.AX', timeframe: '1h', candle_time: now, signal_score: 72, signal_score_delta: 5, signal_status: 'watchlist_setup', close: 130 }] }], error: null };
    tables.portfolio_positions = { data: [position], error: null };
    tables.portfolio_signal_overlay = { data: [scoredOverlay(now)], error: null };
    // Both from the hourly scan: the change is that score's own.
    const [same] = (await getDashboardData()).portfolio;
    expect(same).toMatchObject({ signalScore: 72, hourlyScore: true, scoreDelta: 5 });
    expect(same).not.toHaveProperty('changeLeftOut');
    // The name is read again on daily prices: 61, up 9. The hourly 72 stays, and the 9 is not put beside it.
    recomputed.score = 61;
    recomputed.daily = true;
    const mixed = await getDashboardData();
    expect(mixed.signals[0]).toMatchObject({ score: 61, scoreDelta: 9 });
    expect(mixed.portfolio[0]).toMatchObject({ signalScore: 72, hourlyScore: true, scoreDelta: null, changeLeftOut: true });
    // With no score from the scan, both are daily and the change is shown.
    tables.portfolio_signal_overlay = { data: [], error: null };
    const [daily] = (await getDashboardData()).portfolio;
    expect(daily).toMatchObject({ signalScore: 61, scoreDelta: 9 });
    expect(daily).not.toHaveProperty('changeLeftOut');
  });

  it('keeps the account watch setup equal to its name page while naming a different alert scan score', async () => {
    const now = new Date().toISOString();
    recomputed.score = 73; // Daily-bar name-page recompute, separate from the worker's stored 1H score.
    tables.stock_tickers = { data: [{ symbol: 'CBA.AX', company_name: 'CBA', is_active: true, scan_timeframe: '1h', stock_signals: [{ symbol: 'CBA.AX', timeframe: '1h', candle_time: now, signal_score: 61, signal_type: 'momentum_recovery_v1', signal_status: 'watchlist_setup', raw_payload: { close: 120 } }] }], error: null };
    tables.watchlist_items = { data: [{ id: 'w1', symbol: 'CBA.AX', target_price: null, target_signal_score: 75, notes: null, is_active: true }], error: null };
    tables.watchlist_signal_overlay = { data: [{ ...scoredOverlay(now), signal_score: 88, watchlist_trigger_state: 'triggered', watchlist_item_id: 'w1' }], error: null };
    const data = await getDashboardData();
    expect(data.signals[0].score).toBe(73);
    expect(data.watchlist[0]).toMatchObject({ signalScore: 73, alertScanScore: 88, targetSignalScore: 75, triggerState: 'triggered' });
    expect(data.watchlist[0].priceAsOf).toBe(now);
    expect(data.watchlist[0].priceBarDay).toBeUndefined();
    // The price is the alert scan's and the move the signal's, so the move keeps the signal's own time.
    expect(data.watchlist[0].moveDay).toEqual({ priceDay: data.signals[0].priceDay, priceFinal: data.signals[0].priceFinal, asOf: data.signals[0].lastUpdated });
  });

  it('dates a met rule by the scan that last wrote its overlay, and gives no time when the row has none', async () => {
    // One row per name per candle, rewritten by every scan: created_at is the first scan's time.
    const first = '2026-12-18T14:32:00.000Z';
    const last = '2026-12-18T20:32:00.000Z';
    const overlay = { ...scoredOverlay(new Date().toISOString()), watchlist_trigger_state: 'triggered', watchlist_item_id: 'w1', created_at: first };
    tables.watchlist_items = { data: [{ id: 'w1', symbol: 'CBA.AX', target_price: null, target_signal_score: 60, notes: null, is_active: true }], error: null };
    tables.watchlist_signal_overlay = { data: [{ ...overlay, explanation: { ...overlay.explanation, scanned_at: last } }], error: null };
    expect((await getDashboardData()).watchlist[0]).toMatchObject({ triggerState: 'triggered', ruleReadAt: last });
    // A row from before the worker kept the scan's time: no time at all, never the first write's.
    tables.watchlist_signal_overlay = { data: [overlay], error: null };
    const [row] = (await getDashboardData()).watchlist;
    expect(row.triggerState).toBe('triggered');
    expect(row.ruleReadAt).toBeUndefined();
  });

  it('values each lot of one name from its own overlay, not the first lot\'s', async () => {
    const stamp = new Date().toISOString();
    const lotA = { ...position, id: 'lot-a', quantity: 10, average_buy_price: 100 };
    const lotB = { ...position, id: 'lot-b', quantity: 2, average_buy_price: 150 };
    tables.portfolio_positions = { data: [lotA, lotB], error: null };
    const overlay = (position_id: string, market_value: number, unrealised_pl: number, portfolio_weight_pct: number) => ({
      ...scoredOverlay(stamp),
      position_id,
      market_value,
      unrealised_pl,
      unrealised_pl_pct: 10,
      portfolio_weight_pct,
    });
    tables.portfolio_signal_overlay = { data: [overlay('lot-a', 1300, 300, 83.3), overlay('lot-b', 260, -40, 16.7)], error: null };
    const lots = (await getDashboardData()).portfolio;
    expect(lots.map((lot) => [lot.id, lot.marketValue, lot.unrealisedPnl, lot.portfolioWeight])).toEqual([
      ['lot-a', 1300, 300, 83.3],
      ['lot-b', 260, -40, 16.7],
    ]);
    expect(lots.every((lot) => lot.priceAsOf === stamp)).toBe(true);
  });

  it('a lot whose own overlay is old is valued from the price, not from that overlay', async () => {
    tables.portfolio_positions = { data: [{ ...position, id: 'lot-a', quantity: 10, average_buy_price: 100 }], error: null };
    tables.portfolio_signal_overlay = {
      data: [{ ...scoredOverlay('2020-01-02T00:00:00Z'), position_id: 'lot-a', market_value: 999, unrealised_pl: 5, unrealised_pl_pct: 1, portfolio_weight_pct: 50 }],
      error: null,
    };
    lookupMarketQuote.mockResolvedValue({ valid: true, price: 120, currency: 'AUD' });
    const [holding] = (await getDashboardData()).portfolio;
    expect(holding).toMatchObject({ scanned: false, marketValue: 1200, unrealisedPnl: 200 });
  });

  it('a lot edited after its overlay was written is valued from price x quantity, even with a shared signal', async () => {
    const now = Date.now();
    const iso = (ms: number) => new Date(ms).toISOString();
    tables.stock_tickers = {
      data: [{ symbol: 'CBA.AX', company_name: 'CBA', is_active: true, scan_timeframe: '1h', stock_signals: [{ symbol: 'CBA.AX', timeframe: '1h', candle_time: iso(now), signal_score: 70, signal_type: 'momentum_recovery_v1', signal_status: 'watchlist_setup', raw_payload: { close: 120 } }] }],
      error: null,
    };
    lookupMarketQuote.mockResolvedValue({ valid: true, price: 120, currency: 'AUD' });
    // The price shown comes from the scan (the overlay's current_price) before the live quote, so the fixture sets it to 120.
    const overlay = { ...scoredOverlay(iso(now - 20 * 60_000)), current_price: 120, position_id: 'lot-a', market_value: 1000, unrealised_pl: 0, unrealised_pl_pct: 0, portfolio_weight_pct: 100 };
    tables.portfolio_signal_overlay = { data: [overlay], error: null };

    // Quantity changed 10 minutes AFTER the overlay's scan: 20 shares now, not the 10 the overlay valued.
    tables.portfolio_positions = { data: [{ ...position, id: 'lot-a', quantity: 20, average_buy_price: 100, updated_at: iso(now - 10 * 60_000) }], error: null };
    let [holding] = (await getDashboardData()).portfolio;
    expect(holding).toMatchObject({ marketValue: 2400, unrealisedPnl: 400 });

    // Edited BEFORE the scan: the overlay already knows, so it is used.
    tables.portfolio_positions = { data: [{ ...position, id: 'lot-a', quantity: 10, average_buy_price: 100, updated_at: iso(now - 40 * 60_000) }], error: null };
    [holding] = (await getDashboardData()).portfolio;
    expect(holding).toMatchObject({ marketValue: 1000 });
  });

  it('goes back to price only when that score is old', async () => {
    tables.portfolio_positions = { data: [position], error: null };
    tables.portfolio_signal_overlay = { data: [scoredOverlay('2020-01-02T00:00:00Z')], error: null };
    const [holding] = (await getDashboardData()).portfolio;
    // No score, never a 0 one.
    expect(holding).toMatchObject({ scanned: false, signalScore: null, scoreDelta: null });
  });

  it('reads a watch level set before a share split in the new shares, or not at all', async () => {
    const row = { id: 'w1', symbol: 'CBA.AX', target_price: 1000, target_signal_score: null, notes: null, is_active: true };
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    readActions.mockResolvedValue({ splits: [{ date: ago(10).slice(0, 10), factor: 10, label: '10-for-1' }] });
    lookupMarketQuote.mockResolvedValue({ valid: true, price: 110, currency: 'AUD' });

    // Set before the split: $1,000 is $100 in today's shares.
    tables.watchlist_items = { data: [{ ...row, created_at: ago(40), updated_at: ago(40) }], error: null };
    let [watch] = (await getDashboardData()).watchlist;
    expect(watch.targetBuyZone).toBe(100);
    expect(watch.distanceToTarget).toBeCloseTo(10, 5);
    expect(watch.levelNote).toContain('reads your level as');

    // Set after it: as typed.
    tables.watchlist_items = { data: [{ ...row, created_at: ago(40), updated_at: ago(2) }], error: null };
    [watch] = (await getDashboardData()).watchlist;
    expect(watch.targetBuyZone).toBe(1000);
    expect(watch.levelNote).toBeUndefined();

    // No date at all: not checked.
    tables.watchlist_items = { data: [row], error: null };
    [watch] = (await getDashboardData()).watchlist;
    expect(watch).toMatchObject({ levelUnchecked: true, triggerState: 'not_ready', alertStatus: 'Not checked' });
    expect(watch.distanceToTarget).toBeNaN();
    expect(watch.levelNote).toContain('set before a share split');

    // History unreadable: not checked.
    readActions.mockResolvedValue(null);
    [watch] = (await getDashboardData()).watchlist;
    expect(watch.levelUnchecked).toBe(true);
    expect(watch.levelNote).toContain('unavailable');
    readActions.mockResolvedValue({ splits: [] });
  });

  it('prices an unscanned watchlist name and measures distance to its target', async () => {
    tables.watchlist_items = {
      data: [{ id: 'w1', symbol: 'CBA.AX', target_price: 100, target_signal_score: null, notes: null, is_active: true }],
      error: null,
    };
    lookupMarketQuote.mockResolvedValue({ valid: true, price: 110, currency: 'AUD' });
    const [row] = (await getDashboardData()).watchlist;
    expect(row.scanned).toBe(false);
    expect(row.currentPrice).toBe(110);
    expect(row.distanceToTarget).toBeCloseTo(10);
  });
});

describe('getDashboardData without Supabase', () => {
  it('still serves the demo market scan', async () => {
    createSupabaseServerClient.mockResolvedValue(null);
    const data = await getDashboardData();
    expect(data.mode).toBe('solo');
    expect(data.unavailable).toBeFalsy();
    expect(data.signals.length).toBeGreaterThan(0);
  });
});

/** A retired symbol outlives its company: ANSS now returns a fund's price. Nothing may show it. */
describe('a ticker Lyra has retired', () => {
  const signalRow = (symbol: string) => ({
    symbol,
    timeframe: '1h',
    candle_time: '2026-12-04T20:00:00Z',
    signal_score: 70,
    signal_type: 'momentum_recovery_v1',
    signal_status: 'watchlist_setup',
    raw_payload: { close: 10.05 },
  });
  const tickerRow = (symbol: string, is_active: boolean) => ({
    symbol,
    company_name: symbol === 'ANSS' ? 'Ansys' : 'Nvidia',
    is_active,
    scan_timeframe: '1h',
    stock_signals: [signalRow(symbol)],
  });

  beforeEach(() => {
    tables.stock_tickers = { data: [tickerRow('ANSS', false), tickerRow('NVDA', true)], error: null };
    tables.portfolio_positions = { data: [{ ...position, symbol: 'ANSS' }], error: null };
    tables.watchlist_items = { data: [{ id: 'w1', symbol: 'ANSS', is_active: true }], error: null };
    tables.watchlist_signal_overlay = { data: [{ symbol: 'ANSS', current_price: 10.05, candle_time: '2026-12-04T20:00:00Z' }], error: null };
    lookupMarketQuote.mockResolvedValue({ valid: true, price: 10.05, currency: 'USD' });
  });

  it('is in no list of signals or tickers, and is named as retired', async () => {
    const data = await getDashboardData();
    expect(data.signals.map((s) => s.symbol)).toEqual(['NVDA']);
    expect(data.tickers.map((t) => t.symbol)).toEqual(['NVDA']);
    expect(data.retiredSymbols).toEqual(['ANSS']);
  });

  it('gets no price on a holding or a watch row', async () => {
    const data = await getDashboardData();
    expect(data.portfolio[0].currentPrice).toBeNaN();
    expect(data.portfolio[0].suggestedAction).toBe('No longer covered');
    expect(data.watchlist[0].currentPrice).toBeNaN();
    expect(lookupMarketQuote).not.toHaveBeenCalled();
  });
});

describe('an account watch level changed since the last scan', () => {
  it('gives the gap and state against the new level, not the stored ones', async () => {
    const scanned = new Date(Date.now() - 2 * 3_600_000).toISOString();
    tables.watchlist_items = { data: [{ id: 'w1', symbol: 'ZZZ', target_price: 50, target_price_set_at: new Date().toISOString(), target_signal_score: 60, is_active: true }], error: null };
    tables.watchlist_signal_overlay = {
      data: [{ watchlist_item_id: 'w1', symbol: 'ZZZ', candle_time: scanned, created_at: scanned, current_price: 100, distance_to_target_price_pct: 0, signal_score: 40, signal_status: 'watch', watchlist_trigger_state: 'triggered', explanation: null }],
      error: null,
    };
    const [row] = (await getDashboardData()).watchlist;
    expect(row.id).toBe('w1');
    expect(row.distanceToTarget).toBe(100);
    expect(row.triggerState).toBe('not_ready');
  });
});
