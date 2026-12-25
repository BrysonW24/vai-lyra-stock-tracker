/**
 * The sample portfolio on Look around. It is made-up purchases of real shares at their real closes, priced like an
 * account's, and it goes to a visitor on Look around only, apart from the holdings anyone really has.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const visit = vi.hoisted(() => ({ user: null as { id: string } | null, cookie: '1' as string | undefined }));
const lookupMarketQuote = vi.hoisted(() => vi.fn());
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => (visit.cookie ? { value: visit.cookie } : undefined) }) }));
vi.mock('@/lib/supabase/server', () => {
  const chain: Record<string, unknown> = { then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve) };
  for (const method of ['select', 'eq', 'in', 'order', 'limit']) chain[method] = () => chain;
  return { createSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: visit.user }, error: null }) }, from: () => chain }) };
});
vi.mock('@/lib/live-signals', () => ({ applyLiveSignals: async (signals: unknown[]) => signals }));
vi.mock('@/lib/market/corporate-actions', () => ({ readHoldingActions: async (symbols: string[]) => Object.fromEntries(symbols.map((symbol) => [symbol, { splits: [], dividends: [], currency: null }])), readActions: async () => ({ splits: [] }) }));
vi.mock('@/lib/market/quote', () => ({ lookupMarketQuote }));

import { getDashboardData, getSampleBook, getSampleWatchlist } from '@/lib/data';
import { compareWithIndex } from '@/lib/portfolio-frame';
import { SAMPLE_LOTS, SAMPLE_SALES, SAMPLE_WATCH } from '@/lib/sample-book';

/** Every price the test needs, in the currency each share trades in. */
const PRICES: Record<string, number> = { 'CBA.AX': 160, 'CSL.AX': 200, NVDA: 140, 'BHP.AX': 58 };

beforeEach(() => {
  visit.user = null;
  visit.cookie = '1';
  lookupMarketQuote.mockReset().mockImplementation(async (symbol: string) => ({ valid: true, price: PRICES[symbol], currency: symbol.endsWith('.AX') ? 'AUD' : 'USD' }));
});

describe('the sample portfolio on Look around', () => {
  it('is priced like an account and kept apart from the holdings anyone really has', async () => {
    const book = await getSampleBook();
    expect(book?.map((row) => [row.symbol, row.currentPrice, row.currency])).toEqual(SAMPLE_LOTS.map((lot) => [lot.symbol, PRICES[lot.symbol], lot.symbol.endsWith('.AX') ? 'AUD' : 'USD']));
    const cba = book?.find((row) => row.symbol === 'CBA.AX');
    expect(cba?.marketValue).toBe(120 * 160);
    expect(cba?.unrealisedPnl).toBeCloseTo(120 * (160 - 117.36) - 19.95, 6);
    // No stored row stands behind it, so nothing can change or remove one.
    expect(book?.every((row) => row.id === null)).toBe(true);
    expect((await getDashboardData()).portfolio).toEqual([]);
  });

  it('is given to nobody else: not an account, not a reader who is not on Look around', async () => {
    visit.user = { id: 'u1' };
    expect(await getSampleBook()).toBeNull();
    visit.user = null;
    visit.cookie = undefined;
    expect(await getSampleBook()).toBeNull();
    expect(lookupMarketQuote).not.toHaveBeenCalled();
  });

  it('has a watchlist too: real names at their own price, with no level or note, for a visitor and nobody else', async () => {
    lookupMarketQuote.mockImplementation(async () => ({ valid: true, price: 500, currency: 'USD' }));
    const names = await getSampleWatchlist();
    expect(names?.map((row) => [row.symbol, row.currentPrice, row.targetBuyZone, row.id])).toEqual(SAMPLE_WATCH.map((symbol) => [symbol, 500, null, undefined]));
    expect((await getDashboardData()).watchlist).toEqual([]);
    visit.user = { id: 'u1' };
    expect(await getSampleWatchlist()).toBeNull();
  });

  it('leaves out the price of a share that could not be read, and never makes one up', async () => {
    lookupMarketQuote.mockImplementation(async (symbol: string) => (symbol === 'CSL.AX' ? { valid: false, price: null, currency: null } : { valid: true, price: PRICES[symbol], currency: symbol.endsWith('.AX') ? 'AUD' : 'USD' }));
    const csl = (await getSampleBook())?.find((row) => row.symbol === 'CSL.AX');
    expect(csl?.currentPrice).toBeNaN();
    expect(csl?.marketValue).toBeNaN();
  });

  it('has what every card needs: two markets, a cost and a day for each, so the comparison leaves none out', async () => {
    const index = { dates: ['2024-01-02', '2026-12-23'], closes: [100, 130] };
    const rows = compareWithIndex((await getSampleBook())!, { AUD: index, USD: index });
    expect(rows.map((row) => [row.currency, row.counted, row.skipped])).toEqual([['USD', 1, 0], ['AUD', 3, 0]]);
  });

  it('sold only shares it had bought, after it bought them, and not on the day it bought another', () => {
    for (const sale of SAMPLE_SALES) {
      expect(sale.date > sale.bought.date).toBe(true);
      // The same purchase as the shares still held.
      expect(SAMPLE_LOTS).toContainEqual(expect.objectContaining({ symbol: sale.symbol, purchaseDate: sale.bought.date, averageBuyPrice: sale.bought.price }));
    }
    // NVDA split ten for one on 10 June 2024: a day before it would need its old price.
    expect(SAMPLE_LOTS.filter((lot) => lot.symbol === 'NVDA').every((lot) => lot.purchaseDate > '2024-06-10')).toBe(true);
  });
});
