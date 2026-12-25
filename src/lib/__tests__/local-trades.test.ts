/**
 * Pins the Solo/demo trade-log contract (local-trades.ts). This store is the fix for a
 * real data-loss bug: on a deployment without Supabase, /api/trades answers {demo:true}
 * and chat-logged trades silently vanished while the UI said "sign in to save" on a
 * build with no accounts to sign into. The pins that matter:
 *
 *  - no fabricated fills: a trade with no notional or no live quote is REFUSED, never
 *    logged with a $0 price;
 *  - holdings parity: a logged buy moves the local holdings book exactly like the
 *    server's log_buy_trade RPC moves the DB one, and undo reverses it exactly;
 *  - the server's undo rule holds locally too: reverse-chronological per symbol.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addLocalTradeLog, loadLocalTradeLogs, previewTradeCash, undoLocalTradeLog } from '@/lib/local-trades';
import { loadLocalHoldings } from '@/lib/local-portfolio';
import {
  loadOnboardingSummary,
  saveOnboardingSummary,
} from '@/lib/onboarding-summary';

function makeWindowWithStorage() {
  const store = new Map<string, string>();
  return {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
    dispatchEvent: () => true,
  };
}

/** Stub the quote lookup the store prices fills from. */
function stubQuote(price: number | null) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      json: async () => (price === null ? { valid: false, price: null } : { valid: true, price }),
    })),
  );
}

beforeEach(() => {
  vi.stubGlobal('window', makeWindowWithStorage());
  vi.useFakeTimers({ now: new Date('2026-07-20T00:00:00Z') });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('addLocalTradeLog', () => {
  it('refuses a zero-notional trade and logs nothing', async () => {
    stubQuote(100);
    expect(await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0 })).toBeNull();
    expect(loadLocalTradeLogs()).toHaveLength(0);
  });

  it('refuses when no live quote exists - never logs a made-up fill', async () => {
    stubQuote(null);
    expect(await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 5000 })).toBeNull();
    expect(loadLocalTradeLogs()).toHaveLength(0);
  });

  it('logs a buy priced off the quote and creates the matching local holding', async () => {
    stubQuote(200);
    const log = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 5000, source: 'chat' });
    expect(log).not.toBeNull();
    expect(log!.quantity_delta).toBeCloseTo(25); // 5000 / 200
    expect(log!.cash_delta).toBe(-5000);
    expect(log!.status).toBe('applied');

    const holding = loadLocalHoldings().find((h) => h.symbol === 'NVDA');
    expect(holding?.quantity).toBeCloseTo(25);
    expect(holding?.averageBuyPrice).toBeCloseTo(200);
  });

  it('records a typed share count and price as typed, not the quote', async () => {
    stubQuote(200);
    const log = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 1, shares: 10, price: 180 });
    expect(log).toMatchObject({ quantity_delta: 10, fill_price: 180, notional_value: 1800, cash_delta: -1800 });
    const holding = loadLocalHoldings().find((h) => h.symbol === 'NVDA');
    expect(holding?.quantity).toBeCloseTo(10);
    expect(holding?.averageBuyPrice).toBeCloseTo(180);
  });

  it('refuses half a typed pair, or one over the API ceiling', async () => {
    stubQuote(200);
    for (const typed of [{ shares: 10 }, { price: 180 }, { shares: 2_000_000_000, price: 1 }, { shares: 1, price: 200_000_000 }]) {
      expect(await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 1800, ...typed })).toBeNull();
    }
    expect(loadLocalTradeLogs()).toHaveLength(0);
  });

  it('atomically debits and restores the saved Solo cash balance', async () => {
    stubQuote(50);
    expect(
      saveOnboardingSummary({
        onboarded: true,
        tradedBefore: 'yes',
        portfolioCount: 0,
        watchlistCount: 0,
        capital: { baseCurrency: 'AUD', cashAvailable: 10_000 },
      }),
    ).toBe(true);

    const log = await addLocalTradeLog({
      side: 'buy',
      symbol: 'BHP.AX',
      notional: 1_000,
    });
    expect(log).not.toBeNull();
    expect(loadOnboardingSummary()?.capital?.cashAvailable).toBe(9_000);

    expect(undoLocalTradeLog(log!.id).ok).toBe(true);
    expect(loadOnboardingSummary()?.capital?.cashAvailable).toBe(10_000);
    expect(loadLocalHoldings()).toEqual([]);
  });

  it('refuses the whole local trade when it would overdraw saved cash', async () => {
    stubQuote(50);
    saveOnboardingSummary({
      onboarded: true,
      tradedBefore: 'yes',
      portfolioCount: 0,
      watchlistCount: 0,
      capital: { baseCurrency: 'AUD', cashAvailable: 500 },
    });

    expect(
      await addLocalTradeLog({
        side: 'buy',
        symbol: 'BHP.AX',
        notional: 1_000,
      }),
    ).toBeNull();
    expect(loadOnboardingSummary()?.capital?.cashAvailable).toBe(500);
    expect(loadLocalHoldings()).toEqual([]);
    expect(loadLocalTradeLogs()).toEqual([]);
  });

  it('a second buy at a higher price moves the average exactly', async () => {
    stubQuote(200);
    await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 5000 });
    vi.advanceTimersByTime(1000);
    stubQuote(400);
    await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 5000 });

    const holding = loadLocalHoldings().find((h) => h.symbol === 'NVDA');
    expect(holding?.quantity).toBeCloseTo(37.5); // 25 + 12.5
    expect(holding?.averageBuyPrice).toBeCloseTo(10000 / 37.5); // 266.67
  });
});

describe('undoLocalTradeLog', () => {
  it('enforces reverse-chronological undo per symbol, like the server RPC', async () => {
    stubQuote(200);
    const first = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 5000 });
    vi.advanceTimersByTime(1000);
    const second = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 5000 });

    const blocked = undoLocalTradeLog(first!.id);
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toMatch(/reverse order/);

    expect(undoLocalTradeLog(second!.id).ok).toBe(true);
    expect(undoLocalTradeLog(first!.id).ok).toBe(true);
  });

  it('reverses the holdings book exactly - undoing the only buy removes the holding', async () => {
    stubQuote(200);
    const log = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 5000 });
    expect(loadLocalHoldings()).toHaveLength(1);

    expect(undoLocalTradeLog(log!.id).ok).toBe(true);
    expect(loadLocalHoldings()).toHaveLength(0);
    expect(loadLocalTradeLogs()[0]?.status).toBe('undone');
  });

  it('restores the prior average when undoing the second of two buys', async () => {
    stubQuote(200);
    await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 5000 });
    vi.advanceTimersByTime(1000);
    stubQuote(400);
    const second = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 5000 });

    expect(undoLocalTradeLog(second!.id).ok).toBe(true);
    const holding = loadLocalHoldings().find((h) => h.symbol === 'NVDA');
    expect(holding?.quantity).toBeCloseTo(25);
    expect(holding?.averageBuyPrice).toBeCloseTo(200);
  });

  it('refuses an id that is not on this device, and refuses a double undo', async () => {
    stubQuote(200);
    const log = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 5000 });
    expect(undoLocalTradeLog('local-nope').ok).toBe(false);
    expect(undoLocalTradeLog(log!.id).ok).toBe(true);
    expect(undoLocalTradeLog(log!.id)).toEqual({ ok: false, error: 'Already undone.' });
  });
});

describe('a typed fee and day (row 396)', () => {
  it('saves both: the fee is part of the cash taken, the day dates the lot', async () => {
    stubQuote(120);
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'USD', cashAvailable: 1000 } });
    const log = await addLocalTradeLog({ side: 'buy', symbol: 'AMD', notional: 600, shares: 5, price: 120, fee: 9.5, tradedOn: '2026-12-02', source: 'chat' });
    expect(log).toMatchObject({ fee: 9.5, traded_on: '2026-12-02', cash_delta: -609.5, quantity_delta: 5, fill_price: 120 });
    const holding = loadLocalHoldings().find((h) => h.symbol === 'AMD');
    expect(holding).toMatchObject({ quantity: 5, averageBuyPrice: 120, brokerageFee: 9.5, purchaseDate: '2026-12-02' });
    expect(loadOnboardingSummary()?.capital?.cashAvailable).toBe(390.5);
  });

  it('ignores a fee or day sent without a typed count and price', async () => {
    stubQuote(200);
    const log = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 5000, fee: 9.5, tradedOn: '2026-12-02' });
    expect(log?.fee).toBeUndefined();
    expect(log?.traded_on).toBeUndefined();
    expect(log?.cash_delta).toBe(-5000);
  });
});

describe('a sale whose fee is more than it brings in', () => {
  /** 2 sold at 15 is 30. */
  const sale = (fee: number) => ({ side: 'sell' as const, symbol: 'NVDA', shares: 2, price: 15, fee });
  // The words of the account's own save (log_sell_trade).
  const WORDS = 'A fee cannot be more than the sale itself.';

  it('is refused before and on the save, in the words an account gets, and changes nothing', async () => {
    stubQuote(15);
    await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 1000, shares: 10, price: 100 });
    const holdings = JSON.stringify(loadLocalHoldings());
    expect(await previewTradeCash(sale(30.01))).toEqual({ kind: 'refused', words: WORDS });
    const said: string[] = [];
    expect(await addLocalTradeLog({ ...sale(30.01), notional: 30, onRefused: (words) => said.push(words) })).toBeNull();
    expect(said).toEqual([WORDS]);
    expect(loadLocalTradeLogs()).toHaveLength(1);
    expect(JSON.stringify(loadLocalHoldings())).toBe(holdings);
  });

  it('is logged when the fee is all of it, bringing in nothing', async () => {
    stubQuote(15);
    await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 1000, shares: 10, price: 100 });
    expect((await previewTradeCash(sale(30))).kind).not.toBe('refused');
    expect(await addLocalTradeLog({ ...sale(30), notional: 30 })).toMatchObject({ fee: 30, cash_delta: 0 });
  });

  it('is a rule for sales only: a buy may cost more in fees than in shares', async () => {
    stubQuote(15);
    expect(await addLocalTradeLog({ ...sale(35), side: 'buy', notional: 30 })).toMatchObject({ fee: 35, cash_delta: -65 });
  });
});

describe('a sale is refused when it is bigger than the position (real store)', () => {
  it('refuses selling more than held, and leaves holdings and log untouched', async () => {
    stubQuote(100);
    await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 1000, shares: 10, price: 100 });
    const reasons: Array<[string, string | undefined]> = [];
    const refused = await addLocalTradeLog({
      side: 'sell', symbol: 'NVDA', notional: 5000, shares: 50, price: 100,
      onRefused: (r, f) => reasons.push([r, f]),
    });
    expect(refused).toBeNull();
    expect(reasons[0][1]).toBe('shares');
    expect(reasons[0][0]).toContain('hold 10');
    expect(loadLocalHoldings().find((h) => h.symbol === 'NVDA')?.quantity).toBe(10);
    expect(loadLocalTradeLogs()).toHaveLength(1);
  });

  it('refuses selling a name never held', async () => {
    stubQuote(100);
    const reasons: Array<[string, string | undefined]> = [];
    const refused = await addLocalTradeLog({
      side: 'sell', symbol: 'AAPL', notional: 100, shares: 1, price: 100,
      onRefused: (r, f) => reasons.push([r, f]),
    });
    expect(refused).toBeNull();
    expect(reasons[0][1]).toBe('symbol');
    expect(loadLocalTradeLogs()).toHaveLength(0);
  });

  it('still allows selling what is held', async () => {
    stubQuote(100);
    await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 1000, shares: 10, price: 100 });
    const sold = await addLocalTradeLog({ side: 'sell', symbol: 'NVDA', notional: 400, shares: 4, price: 100 });
    expect(sold).not.toBeNull();
    expect(loadLocalHoldings().find((h) => h.symbol === 'NVDA')?.quantity).toBe(6);
  });
});
