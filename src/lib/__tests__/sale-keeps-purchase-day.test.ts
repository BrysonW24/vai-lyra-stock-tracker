/** The day a holding was bought is moved by a buy, never by a sale: the twelve-month tax date is counted from it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import { addLocalTradeLog } from '@/lib/local-trades';

const held = () => loadLocalHoldings().find((row) => row.symbol === 'NVDA');
const trade = (side: 'buy' | 'sell', shares: number, tradedOn?: string) => addLocalTradeLog({ side, symbol: 'NVDA', notional: 0, shares, price: 150, tradedOn });

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key) },
    dispatchEvent: () => true,
  });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ valid: true, price: 150, currency: 'USD' }) })));
});
afterEach(() => void vi.unstubAllGlobals());

describe('the purchase day of a holding on this device', () => {
  it('stays when a sale is dated before it', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 100, averageBuyPrice: 120, purchaseDate: '2026-12-01' }]);
    expect(await trade('sell', 10, '2024-01-10')).not.toBeNull();
    expect(held()).toMatchObject({ quantity: 90, purchaseDate: '2026-12-01' });
  });

  it('is not made up from a sale when none was saved', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 100, averageBuyPrice: 120 }]);
    expect(await trade('sell', 10, '2026-12-02')).not.toBeNull();
    expect(held()!.quantity).toBe(90);
    expect(held()).not.toHaveProperty('purchaseDate');
  });

  it('still moves earlier on a buy, and never later', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 100, averageBuyPrice: 120, purchaseDate: '2026-06-01' }]);
    await trade('buy', 1, '2026-12-01');
    expect(held()!.purchaseDate).toBe('2026-06-01');
    await trade('buy', 1, '2026-01-15');
    expect(held()!.purchaseDate).toBe('2026-01-15');
  });
});
