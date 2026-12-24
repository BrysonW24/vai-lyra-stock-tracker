// @vitest-environment jsdom
/**
 * Your book for a signed-in account, along the whole path: the scanner's stored row, the live daily prices put
 * over it, then the card. The scanner stores no day change, so every stored row starts with its move not known; the
 * live prices are what read it. Nothing on that path is replaced by a stand-in except the database and the
 * price source.
 */
import { cleanup, render, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MarketContextSnapshot } from '@/lib/market-context';

type Result = { data: unknown; error: unknown };
const tables: Record<string, Result> = {};
function query(table: string) {
  const chain: Record<string, unknown> = {
    then: (resolve: (value: Result) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(tables[table] ?? { data: [], error: null }).then(resolve, reject),
  };
  for (const method of ['select', 'eq', 'in', 'order', 'limit']) chain[method] = () => chain;
  return chain;
}
vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) }, from: query }) }));
vi.mock('@/lib/market/corporate-actions', () => ({ readHoldingActions: async () => ({}), readActions: async () => ({ splits: [] }) }));
vi.mock('@/lib/market/quote', () => ({ lookupMarketQuote: async () => ({ valid: false, price: null, currency: null }) }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => undefined }));

import { SimpleBook } from '@/components/simple/SimpleBook';
import { SimpleSetups } from '@/components/simple/SimpleSetups';
import { getDashboardData } from '@/lib/data';
import { demoMarketContext } from '@/lib/market-context';

const market: MarketContextSnapshot = { ...demoMarketContext, source: 'live', sp500ChangePct: -0.31 };

/** 260 daily closes whose last two are 100 and 102: a day's move of +2%. */
function priceSource(answers: boolean) {
  const closes = [...Array.from({ length: 258 }, (_, i) => 100 + Math.sin(i / 7) * 5), 100, 102];
  const chart = { chart: { result: [{ indicators: { quote: [{ close: closes, high: closes, low: closes, volume: closes.map(() => 1_000_000) }] } }] } };
  vi.stubGlobal('fetch', async () => (answers ? new Response(JSON.stringify(chart)) : new Response('', { status: 500 })));
}

/** A row as the hourly scanner stores it: its payload has no day change (workers/stock_scanner). */
const storedRow = (symbol: string, signal: Record<string, unknown> = {}) => ({
  symbol, company_name: symbol, is_active: true, scan_timeframe: '1h',
  stock_signals: [{ symbol, timeframe: '1h', candle_time: new Date().toISOString(), signal_score: 61, signal_type: 'momentum_recovery_v1', signal_status: 'watchlist_setup', raw_payload: { close: 101, rsi_14: 44, volume_ratio: 1.1 }, ...signal }],
});
const held = (symbol: string) => ({ id: symbol, symbol, quantity: 10, average_buy_price: 90, brokerage_fee: 0, purchase_date: null, notes: null, is_active: true });

beforeEach(() => { for (const key of Object.keys(tables)) delete tables[key]; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Your book, from the stored scan to the card', () => {
  it("shows the day's move of a book of scanned names once the live prices have read it", async () => {
    priceSource(true);
    tables.stock_tickers = { data: [storedRow('NVDA'), storedRow('AMD')], error: null };
    tables.portfolio_positions = { data: [held('NVDA'), held('AMD')], error: null };
    const data = await getDashboardData();
    expect(data.signals.map((signal) => signal.priceChange1d.toFixed(2))).toEqual(['2.00', '2.00']);
    const { container } = render(<SimpleBook data={data} market={market} />);
    await waitFor(() => expect(container.textContent).toMatch(/\+\$\d+ \(\+2\.00%\)/));
    expect(container.textContent).not.toMatch(/not known|no (price )?move/i);
  });

  it('says the move is not known, never a flat day, when the live prices did not answer', async () => {
    priceSource(false);
    tables.stock_tickers = { data: [storedRow('MSFT')], error: null };
    tables.portfolio_positions = { data: [held('MSFT')], error: null };
    const { container } = render(<SimpleBook data={await getDashboardData()} market={market} />);
    await waitFor(() => expect(container.textContent).toContain('Latest move not known'));
    expect(container.textContent).not.toContain('0.00%');
  });
});

describe('Ones to watch, from the stored scan to the card', () => {
  const strong = { signal_score: 86, signal_status: 'strong_setup' };

  // The card lists a name only with a reason to show, and a stored row has none (watch-reasons.ts), so the
  // name is not drawn as a row here. What must hold along the whole path is what the card says instead.
  it("says the day's prices did not load, never a +0.0% move or a quiet day, for a strong stored setup the live prices did not answer for", async () => {
    priceSource(false);
    tables.stock_tickers = { data: [storedRow('MU', strong)], error: null };
    const data = await getDashboardData();
    expect(data.signals.map((signal) => [signal.symbol, Number.isNaN(signal.priceChange1d)])).toEqual([['MU', true]]);
    const { container } = render(<SimpleSetups data={data} />);
    expect(container.textContent).toContain("The day's prices did not load just now.");
    expect(container.textContent).not.toContain('Nothing new to watch today');
    expect(container.textContent).not.toMatch(/0\.0+%/);
  });
});
