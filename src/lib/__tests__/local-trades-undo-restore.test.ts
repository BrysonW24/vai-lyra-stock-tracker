/**
 * Undo puts the holding back exactly as it was before the trade: a sell that closed a lot brings the
 * shares back at their cost, not at no cost; a buy with a fee and a day takes both back. An older log
 * that kept no copy of the holding restores what can be worked out and asks for the average cost to be
 * checked. A trade dated today is never described as back-dated.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addLocalTradeLog, loadLocalTradeLogs, undoLocalTradeLog, type LocalTradeLog } from '@/lib/local-trades';
import { addLocalHolding, loadLocalHoldings } from '@/lib/local-portfolio';
import { saveOnboardingSummary } from '@/lib/onboarding-summary';

let store: Map<string, string>;
function makeWindow() {
  store = new Map();
  return {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
    dispatchEvent: () => true,
  };
}

function stub(audPerUsd: number | null = null) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/api/portfolio/fx'
        ? { ok: true, json: async () => ({ audPerUsd, rateSession: audPerUsd ? '2026-07-17' : null }) }
        : { ok: true, json: async () => ({ valid: true, price: 150, currency: 'USD' }) },
    ),
  );
}

const LOT = { symbol: 'NVDA', quantity: 10, averageBuyPrice: 120, brokerageFee: 9.5, purchaseDate: '2026-03-02', notes: 'core' };
const held = () => loadLocalHoldings().find((h) => h.symbol === 'NVDA');

beforeEach(() => {
  vi.stubGlobal('window', makeWindow());
  vi.useFakeTimers({ now: new Date('2026-07-20T00:00:00Z') });
  stub();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('undo puts the holding back as it was', () => {
  it('brings back a lot a sell closed, at its own cost, fee and day, not at no cost', async () => {
    addLocalHolding(LOT);
    const sell = await addLocalTradeLog({ side: 'sell', symbol: 'NVDA', notional: 0, shares: 10, price: 150 });
    expect(held()).toBeUndefined();
    expect(sell?.holding_before).toEqual(LOT);
    expect(undoLocalTradeLog(sell!.id)).toEqual({ ok: true });
    expect(held()).toEqual(LOT);
  });

  it('takes back a buy\'s fee and the earlier day it moved the lot to', async () => {
    addLocalHolding(LOT);
    const buy = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 5, price: 150, fee: 4, tradedOn: '2026-01-15' });
    expect(held()).toMatchObject({ quantity: 15, brokerageFee: 13.5, purchaseDate: '2026-01-15' });
    expect(undoLocalTradeLog(buy!.id)).toEqual({ ok: true });
    expect(held()).toEqual(LOT);
  });

  it('removes a lot the buy opened', async () => {
    const buy = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 5, price: 150, fee: 4 });
    expect(buy?.holding_before).toBeNull();
    undoLocalTradeLog(buy!.id);
    expect(loadLocalHoldings()).toEqual([]);
  });
});

describe('an older log with no copy of the holding', () => {
  /** Drop the copy from the stored log, as a log saved before it was kept. */
  function asOlder(id: string) {
    const logs = loadLocalTradeLogs().map((log) => {
      if (log.id !== id) return log;
      const { holding_before: _gone, ...rest } = log;
      return rest as LocalTradeLog;
    });
    store.set('lyra.trades.logs', JSON.stringify(logs));
    expect(loadLocalTradeLogs().find((log) => log.id === id)).not.toHaveProperty('holding_before');
  }

  it('brings back the shares a sell closed and asks for the average cost to be checked', async () => {
    addLocalHolding(LOT);
    const sell = await addLocalTradeLog({ side: 'sell', symbol: 'NVDA', notional: 0, shares: 10, price: 150 });
    asOlder(sell!.id);
    const undone = undoLocalTradeLog(sell!.id);
    expect(undone).toEqual({ ok: true, note: "This trade was logged before Lyra kept a copy of the holding, so check NVDA's average cost." });
    // No cost saved (0 on this device), never the sell price passed off as the cost.
    expect(held()).toEqual({ symbol: 'NVDA', quantity: 10, averageBuyPrice: 0 });
  });

  it('works a buy back out of the average and the fee, and asks for the average to be checked', async () => {
    addLocalHolding(LOT);
    const buy = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 5, price: 150, fee: 4 });
    asOlder(buy!.id);
    const undone = undoLocalTradeLog(buy!.id);
    expect(undone.note).toContain("check NVDA's average cost");
    expect(held()).toMatchObject({ quantity: 10, brokerageFee: 9.5, notes: 'core' });
    expect(held()!.averageBuyPrice).toBeCloseTo(120, 6);
  });
});

describe('the day of the rate', () => {
  const cashInAud = () =>
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { cashAvailable: 10_000, baseCurrency: 'AUD' } });

  it('does not call a trade dated today back-dated when the latest rate is an earlier close', async () => {
    // Midday UTC is 20 Jul from Los Angeles to Sydney, so the device's day does not hang on the runner's zone.
    vi.setSystemTime(new Date('2026-07-20T12:00:00Z'));
    cashInAud();
    stub(1.544);
    const notes: string[] = [];
    await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 1, price: 150, tradedOn: '2026-07-20', onNotice: (w) => notes.push(w) });
    expect(notes).toEqual(['Took A$231.60 from your cash at 1.544 AUD per USD, the rate of Fri 17 Jul.']);
  });

  it('still says a trade dated before today used the latest rate', async () => {
    cashInAud();
    stub(1.544);
    const notes: string[] = [];
    await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 1, price: 150, tradedOn: '2026-07-14', onNotice: (w) => notes.push(w) });
    expect(notes[0]).toContain('the latest rate Lyra has (Fri 17 Jul), not the rate on Tue 14 Jul.');
  });
});
