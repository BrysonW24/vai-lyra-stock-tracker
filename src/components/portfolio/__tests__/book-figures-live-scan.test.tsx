// @vitest-environment jsdom
/**
 * Portfolio's figures for a signed-in account, along the whole path: the scanner's stored row, the live daily
 * prices put over it, then the tiles. The scanner stores no day change, so every stored row starts marked as
 * unread; the live prices are what read it. Only the database and the price source are stand-ins. The twin of
 * simple/__tests__/book-live-scan.test.tsx, which does this for Home.
 */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

type Result = { data: unknown; error: unknown };
const tables: Record<string, Result> = {};
function query(table: string) {
  const chain: Record<string, unknown> = {
    then: (resolve: (value: Result) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(tables[table] ?? { data: [], error: null }).then(resolve, reject),
  };
  for (const method of ['select', 'eq', 'in', 'order', 'limit']) chain[method] = () => chain;
  return chain;
}
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) }, from: query }) }));
/** The history of splits and dividends, as read for a share that had none. Null is a history that could not be read. */
const history: { answers: boolean; dividends: Array<{ exDate: string; amount: number }> } = { answers: true, dividends: [] };
const none = () => (history.answers ? { currency: 'USD', dividends: history.dividends, splits: [], readAt: '2026-12-24T00:00:00Z', closes: {} } : null);
vi.mock('@/lib/market/corporate-actions', () => ({
  readHoldingActions: async (symbols: string[]) => Object.fromEntries(symbols.map((symbol) => [symbol, none()])),
  readActions: async () => none(),
}));
vi.mock('@/lib/market/quote', () => ({ lookupMarketQuote: async () => ({ valid: false, price: null, currency: null }) }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => undefined }));

import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { getDashboardData } from '@/lib/data';

/** 260 daily closes whose last two are 100 and 102: a day's move of +2%. The page's own reads are not answered. */
function priceSource(answers: boolean) {
  const closes = [...Array.from({ length: 258 }, (_, i) => 100 + Math.sin(i / 7) * 5), 100, 102];
  const chart = { chart: { result: [{ indicators: { quote: [{ close: closes, high: closes, low: closes, volume: closes.map(() => 1_000_000) }] } }] } };
  vi.stubGlobal('fetch', async (url: unknown) => (answers && !String(url).startsWith('/') ? new Response(JSON.stringify(chart)) : new Response('', { status: 500 })));
}

/** A row as the hourly scanner stores it: its payload has no day change (workers/stock_scanner). */
const storedRow = (symbol: string) => ({
  symbol, company_name: symbol, is_active: true, scan_timeframe: '1h',
  stock_signals: [{ symbol, timeframe: '1h', candle_time: new Date().toISOString(), signal_score: 61, signal_type: 'momentum_recovery_v1', signal_status: 'watchlist_setup', raw_payload: { close: 101, rsi_14: 44, volume_ratio: 1.1 } }],
});
const held = (symbol: string) => ({ id: symbol, symbol, quantity: 10, average_buy_price: 90, brokerage_fee: 0, purchase_date: null, notes: null, is_active: true });

beforeEach(() => {
  installMemoryStorage();
  history.answers = true;
  history.dividends = [];
  for (const key of Object.keys(tables)) delete tables[key];
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Portfolio’s figures, from the stored scan to the tiles', () => {
  it("shows the day's move of the whole book once the live prices have read it", async () => {
    priceSource(true);
    tables.stock_tickers = { data: [storedRow('NVDA'), storedRow('AMD')], error: null };
    tables.portfolio_positions = { data: [held('NVDA'), held('AMD')], error: null };
    const data = await getDashboardData();
    expect(data.mode).toBe('supabase');
    render(<PortfolioView data={data} firstView />);
    const total = await screen.findByRole('region', { name: 'Portfolio total' });
    await waitFor(() => expect(total.textContent).toContain('+2.0%'));
    expect(total.textContent).toContain('Worth');
    expect(total.textContent).not.toMatch(/not known|leaves out|of 2 holdings/i);
  });

  it("puts the same move on each holding's tile, and keeps its price when the daily closes were not read", async () => {
    priceSource(true);
    tables.stock_tickers = { data: [storedRow('NVDA'), storedRow('AMD')], error: null };
    tables.portfolio_positions = { data: [held('NVDA'), held('AMD')], error: null };
    render(<PortfolioView data={await getDashboardData()} firstView />);
    const tiles = within(await screen.findByRole('list', { name: 'A small chart for each holding' })).getAllByRole('listitem');
    expect(tiles).toHaveLength(2);
    for (const tile of tiles) {
      expect(tile.textContent).toContain('+2.0%');
      expect(tile.textContent).toContain('No daily prices read');
      expect(tile.textContent).toMatch(/US\$10[12]\.00/);
    }
  });

  it('says on the tile that the day is not known when no move came back, never a flat day', async () => {
    priceSource(false);
    tables.stock_tickers = { data: [storedRow('MSFT')], error: null };
    tables.portfolio_positions = { data: [held('MSFT')], error: null };
    render(<PortfolioView data={await getDashboardData()} firstView />);
    const list = await screen.findByRole('list', { name: 'A small chart for each holding' });
    // No move and no day for the price came back: the tile says the day is not known, and prints no percent for it.
    expect(list.textContent).toContain('US$101.00Day not known');
    expect(list.textContent).not.toMatch(/0\.0%/);
  });

  it('gives no move for shares whose splits could not be read: the count behind the money is in doubt', async () => {
    priceSource(true);
    history.answers = false;
    tables.stock_tickers = { data: [storedRow('AVGO')], error: null };
    tables.portfolio_positions = { data: [held('AVGO')], error: null };
    render(<PortfolioView data={await getDashboardData()} firstView />);
    const total = await screen.findByRole('region', { name: 'Portfolio total' });
    await waitFor(() => expect(total.textContent).toContain('Latest move not known.'));
    expect(total.textContent).not.toMatch(/2\.0%/);
  });

  it('says what the holdings are due from last year’s dividends, and names the source', async () => {
    const day = (from: number) => new Date(Date.now() + from * 86_400_000).toISOString().slice(0, 10);
    // Went ex-dividend 334 days ago, so 30 days from now, a year of whole weeks on.
    history.dividends = [{ exDate: day(-334), amount: 1.5 }];
    priceSource(true);
    const pricesOnly = globalThis.fetch;
    const read = Object.fromEntries(['NVDA', 'AMD'].map((symbol) => [symbol, none()]));
    vi.stubGlobal('fetch', async (url: unknown, init?: RequestInit) => (String(url) === '/api/holdings/actions' ? Response.json({ actions: read }) : pricesOnly(url as string, init)));
    tables.stock_tickers = { data: [storedRow('NVDA'), storedRow('AMD')], error: null };
    tables.portfolio_positions = { data: [held('NVDA'), held('AMD')], error: null };
    render(<PortfolioView data={await getDashboardData()} firstView showDividends />);
    const card = await screen.findByRole('region', { name: 'Dividends coming' });
    // 10 shares of each, at $1.50 a share.
    await waitFor(() => expect(card.textContent).toContain("About US$30 in the next three months, from last year's dates and amounts."));
    expect(card.querySelectorAll('[data-date-dot]')).toHaveLength(2);
    expect(card.textContent).toContain('Yahoo Finance price history, read');
  });

  it('says the move is not known, never a flat day, when the live prices did not answer', async () => {
    priceSource(false);
    tables.stock_tickers = { data: [storedRow('MSFT')], error: null };
    tables.portfolio_positions = { data: [held('MSFT')], error: null };
    render(<PortfolioView data={await getDashboardData()} firstView />);
    const total = await screen.findByRole('region', { name: 'Portfolio total' });
    await waitFor(() => expect(total.textContent).toContain('Latest move not known.'));
    expect(total.textContent).not.toMatch(/0\.0%/);
  });
});
