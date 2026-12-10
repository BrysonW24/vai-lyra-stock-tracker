// @vitest-environment jsdom
/** Solo book figures that read a missing value as a number: sample closes, a free lot, a zero cost. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { costBasisText } from '@/lib/cost-basis';
import { formatCurrency } from '@/lib/format';
import { demoDashboardData } from '@/lib/demo-data';
import { buildLocalPortfolioHoldings, buildLocalWatchlistRows } from '@/lib/local-dashboard';
import { saveLocalHoldings, loadLocalHoldings } from '@/lib/local-portfolio';
import { addLocalTradeLog } from '@/lib/local-trades';

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
    configurable: true,
  });
  vi.useFakeTimers({ now: new Date('2026-12-10T00:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const quote = (price: number) =>
  vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ valid: true, price }) })));

describe('cost basis tile', () => {
  it('says no cost saved for a currency with none, not A$0.00', () => {
    const text = costBasisText(
      [{ currency: 'USD', cost: 1010, pnl: 200 }, { currency: 'AUD', cost: 0, pnl: Number.NaN }],
      formatCurrency,
    );
    expect(text).toContain('$1,010.00');
    expect(text).toContain('AUD no cost saved');
    expect(text).not.toContain('A$0.00');
  });
});

describe('a failed price read in Solo', () => {
  const sample = { ...demoDashboardData.signals[0], symbol: 'NVDA', close: 180, sample: true };

  it('is not shown as the holding\'s price', () => {
    const [row] = buildLocalPortfolioHoldings([{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 100 }], [sample], {});
    expect(row.currentPrice).toBeNaN();
    expect(row.marketValue).toBeNaN();
    expect(row.scanned).toBe(false);
  });

  it('is not a watch row\'s price either', () => {
    const [row] = buildLocalWatchlistRows([{ symbol: 'NVDA', targetBuyPrice: 100 }], [sample], {});
    expect(row.currentPrice).toBeNaN();
  });
});

describe('a chat buy into a Solo lot', () => {
  it('keeps the lot\'s fee and purchase date', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 100, brokerageFee: 10, purchaseDate: '2025-01-02' }]);
    quote(125);
    await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 1000 });
    expect(loadLocalHoldings().find((h) => h.symbol === 'NVDA')).toMatchObject({ quantity: 18, brokerageFee: 10, purchaseDate: '2025-01-02' });
  });

  it('does not call a lot with no cost free, so no false gain appears', async () => {
    saveLocalHoldings([{ symbol: 'BHP', quantity: 10, averageBuyPrice: 0 }]);
    quote(40);
    await addLocalTradeLog({ side: 'buy', symbol: 'BHP', notional: 200 });
    expect(loadLocalHoldings().find((h) => h.symbol === 'BHP')?.averageBuyPrice).toBe(0);
  });
});

describe('cost basis with no holdings', () => {
  it('says there are no holdings, not a measured zero', () => {
    expect(costBasisText([], (v, c) => `${c}${v.toFixed(2)}`)).toBe('No holdings yet');
  });
});
