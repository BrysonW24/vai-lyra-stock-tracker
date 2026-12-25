/**
 * Undo puts the holding back exactly as it was before the trade: a sell that closed a lot brings the
 * shares back at their cost, not at no cost; a buy with a fee and a day takes both back. An older log
 * that kept no copy of the holding restores what can be worked out and asks for the average cost to be
 * checked. Once the reader has changed the holding since, only the trade's own shares move and the
 * reader's figures stay. A trade dated today is never described as back-dated.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addLocalTradeLog, loadLocalTradeLogs, previewTradeCash, undoLocalTradeLog, type LocalTradeLog } from '@/lib/local-trades';
import { addLocalHolding, loadLocalHoldings, removeLocalHolding } from '@/lib/local-portfolio';
import { loadOnboardingSummary, saveOnboardingSummary } from '@/lib/onboarding-summary';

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

  it('leaves a sale\'s own fee off the shares still held: it came out of the sale', async () => {
    addLocalHolding(LOT);
    const sale = await addLocalTradeLog({ side: 'sell', symbol: 'NVDA', notional: 0, shares: 4, price: 150, fee: 10 });
    // 600 less 10 came in. The 6 left still cost 120 each, with the 9.50 paid to buy.
    expect(sale).toMatchObject({ fee: 10, cash_delta: 590 });
    expect(held()).toMatchObject({ quantity: 6, averageBuyPrice: 120, brokerageFee: 9.5 });
    expect(undoLocalTradeLog(sale!.id)).toEqual({ ok: true });
    expect(held()).toEqual(LOT);
  });

  it('takes a sale\'s fee off the saved cash, before and after it is logged, and undo gives the cash back', async () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'USD', cashAvailable: 1000 } });
    addLocalHolding(LOT);
    // 4 at 150 is 600, less the 10 fee.
    expect(await previewTradeCash({ side: 'sell', symbol: 'NVDA', shares: 4, price: 150, fee: 10 })).toMatchObject({ kind: 'moves', amount: 590 });
    const sale = await addLocalTradeLog({ side: 'sell', symbol: 'NVDA', notional: 0, shares: 4, price: 150, fee: 10 });
    expect(loadOnboardingSummary()?.capital?.cashAvailable).toBe(1590);
    undoLocalTradeLog(sale!.id);
    expect(loadOnboardingSummary()?.capital?.cashAvailable).toBe(1000);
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
    expect(undone).toEqual({ ok: true, note: "This trade was logged before Lyra kept a copy of the holding, so check NVDA's average cost and purchase day." });
    // No cost saved (0 on this device), never the sell price passed off as the cost.
    expect(held()).toEqual({ symbol: 'NVDA', quantity: 10, averageBuyPrice: 0 });
  });

  it('works a buy back out of the average and the fee, and asks for the average to be checked', async () => {
    addLocalHolding(LOT);
    const buy = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 5, price: 150, fee: 4 });
    asOlder(buy!.id);
    const undone = undoLocalTradeLog(buy!.id);
    expect(undone.note).toContain("check NVDA's average cost and purchase day.");
    expect(held()).toMatchObject({ quantity: 10, brokerageFee: 9.5, notes: 'core' });
    expect(held()!.averageBuyPrice).toBeCloseTo(120, 6);
  });

  it('says so when an old buy\'s undo removes the holding', async () => {
    const buy = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 5, price: 150 });
    asOlder(buy!.id);
    const undone = undoLocalTradeLog(buy!.id);
    expect(undone).toEqual({
      ok: true,
      note: 'This trade was logged before Lyra kept a copy of the holding, so Lyra removed NVDA: if you held it before this trade, add those shares back on Portfolio.',
    });
    expect(loadLocalHoldings()).toEqual([]);
  });
});

/** Put a stored log's fields as given, as a copy damaged in storage. */
function setLog(id: string, fields: Record<string, unknown>) {
  const logs = loadLocalTradeLogs().map((log) => (log.id === id ? { ...log, ...fields } : log));
  store.set('lyra.trades.logs', JSON.stringify(logs));
}

describe('a holding the reader changed after the trade', () => {
  const CHANGED = "You changed NVDA after this trade, so Lyra only took the trade's shares off. Check its average cost.";

  it('keeps the reader\'s edit and takes off only the trade\'s shares', async () => {
    addLocalHolding(LOT);
    const buy = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 5, price: 150, fee: 4 });
    addLocalHolding({ symbol: 'NVDA', quantity: 15, averageBuyPrice: 131, brokerageFee: 20, purchaseDate: '2026-02-01', notes: 'edited' });
    expect(undoLocalTradeLog(buy!.id)).toEqual({ ok: true, note: CHANGED });
    expect(held()).toEqual({ symbol: 'NVDA', quantity: 10, averageBuyPrice: 131, brokerageFee: 20, purchaseDate: '2026-02-01', notes: 'edited' });
  });

  it('never deletes shares added after a first buy', async () => {
    const buy = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 5, price: 150 });
    expect(buy?.holding_before).toBeNull();
    // Imported over with more shares, at the reader's own cost.
    addLocalHolding({ symbol: 'NVDA', quantity: 12, averageBuyPrice: 140 });
    expect(undoLocalTradeLog(buy!.id)).toEqual({ ok: true, note: CHANGED });
    expect(held()).toEqual({ symbol: 'NVDA', quantity: 7, averageBuyPrice: 140 });
  });

  it('adds a sell\'s shares back to a holding the reader re-added, keeping their figures', async () => {
    addLocalHolding(LOT);
    const sell = await addLocalTradeLog({ side: 'sell', symbol: 'NVDA', notional: 0, shares: 10, price: 150 });
    addLocalHolding({ symbol: 'NVDA', quantity: 3, averageBuyPrice: 160, notes: 'again' });
    expect(undoLocalTradeLog(sell!.id)).toEqual({
      ok: true,
      note: "You changed NVDA after this trade, so Lyra only added the trade's shares back. Check its average cost.",
    });
    expect(held()).toEqual({ symbol: 'NVDA', quantity: 13, averageBuyPrice: 160, notes: 'again' });
  });

  it('says the cash came back when a buy\'s holding was removed since', async () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { cashAvailable: 10_000, baseCurrency: 'USD' } });
    addLocalHolding(LOT);
    const buy = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 5, price: 150 });
    removeLocalHolding('NVDA');
    expect(undoLocalTradeLog(buy!.id)).toEqual({
      ok: true,
      note: 'You removed NVDA after this trade, so Lyra did not bring it back. The cash it took is back in your saved cash.',
    });
    expect(loadOnboardingSummary()?.capital?.cashAvailable).toBe(10_000);
  });

  it('does not bring back a holding removed since', async () => {
    addLocalHolding(LOT);
    const buy = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 5, price: 150 });
    removeLocalHolding('NVDA');
    expect(undoLocalTradeLog(buy!.id)).toEqual({ ok: true, note: 'You removed NVDA after this trade, so Lyra did not bring it back.' });
    expect(loadLocalHoldings()).toEqual([]);
  });
});

describe('an undo that cannot be done cleanly is refused, with nothing changed', () => {
  const cashIn = () =>
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { cashAvailable: 10_000, baseCurrency: 'USD' } });
  const cash = () => loadOnboardingSummary()?.capital?.cashAvailable;
  const status = (id: string) => loadLocalTradeLogs().find((log) => log.id === id)?.status;

  it('refuses a sell whose remaining holding was removed since', async () => {
    cashIn();
    addLocalHolding(LOT);
    const sell = await addLocalTradeLog({ side: 'sell', symbol: 'NVDA', notional: 0, shares: 4, price: 150 });
    const cashAfterSell = cash();
    removeLocalHolding('NVDA');
    expect(undoLocalTradeLog(sell!.id)).toEqual({ ok: false, error: "You removed NVDA after this sale, so Lyra can't put the shares back. Nothing was changed." });
    expect(loadLocalHoldings()).toEqual([]);
    expect(cash()).toBe(cashAfterSell);
    expect(status(sell!.id)).toBe('applied');
  });

  it('refuses a buy when fewer shares are left than it bought', async () => {
    cashIn();
    addLocalHolding(LOT);
    const buy = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 5, price: 150 });
    const cashAfterBuy = cash();
    addLocalHolding({ ...held()!, quantity: 3 });
    expect(undoLocalTradeLog(buy!.id)).toEqual({ ok: false, error: "You hold 3 NVDA and this trade bought 5. Lyra can't undo it. Nothing was changed." });
    expect(held()).toMatchObject({ quantity: 3 });
    expect(cash()).toBe(cashAfterBuy);
    expect(status(buy!.id)).toBe('applied');
  });

  it('refuses an old buy with fewer shares left too', async () => {
    addLocalHolding(LOT);
    const buy = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 5, price: 150 });
    setLog(buy!.id, { holding_before: undefined, holding_after: undefined });
    addLocalHolding({ ...held()!, quantity: 2 });
    expect(undoLocalTradeLog(buy!.id).error).toBe("You hold 2 NVDA and this trade bought 5. Lyra can't undo it. Nothing was changed.");
    expect(held()).toMatchObject({ quantity: 2 });
  });

  it('removes the holding when exactly the trade\'s shares are left, and says so', async () => {
    addLocalHolding(LOT);
    const buy = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 5, price: 150 });
    addLocalHolding({ ...held()!, quantity: 5, averageBuyPrice: 140 });
    expect(undoLocalTradeLog(buy!.id)).toEqual({
      ok: true,
      note: "You changed NVDA after this trade, so Lyra only took the trade's shares off. Check its average cost. That left no NVDA shares, so Lyra removed NVDA.",
    });
    expect(loadLocalHoldings()).toEqual([]);
  });
});

describe('undos one after another in the same name', () => {
  async function three() {
    addLocalHolding(LOT);
    const first = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 5, price: 150, fee: 4, tradedOn: '2026-01-15' });
    vi.advanceTimersByTime(1000);
    const second = await addLocalTradeLog({ side: 'sell', symbol: 'NVDA', notional: 0, shares: 3, price: 160 });
    vi.advanceTimersByTime(1000);
    const third = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 2, price: 170, fee: 1 });
    return [first!, second!, third!];
  }

  it('puts each copy back exactly when three trades are undone in a row', async () => {
    const [first, second, third] = await three();
    // Each log's after-copy is the next log's before-copy, so every undo finds the holding unchanged.
    expect(second.holding_before).toEqual(first.holding_after);
    expect(third.holding_before).toEqual(second.holding_after);
    expect(undoLocalTradeLog(third.id)).toEqual({ ok: true });
    expect(held()).toEqual(third.holding_before);
    expect(undoLocalTradeLog(second.id)).toEqual({ ok: true });
    expect(held()).toEqual(second.holding_before);
    expect(undoLocalTradeLog(first.id)).toEqual({ ok: true });
    expect(held()).toEqual(LOT);
  });

  it('keeps an edit made between two undos', async () => {
    const [first, second, third] = await three();
    expect(undoLocalTradeLog(third.id)).toEqual({ ok: true });
    addLocalHolding({ ...held()!, brokerageFee: 99 });
    expect(undoLocalTradeLog(second.id).note).toBe("You changed NVDA after this trade, so Lyra only added the trade's shares back. Check its average cost.");
    expect(held()).toMatchObject({ quantity: 15, brokerageFee: 99 });
    expect(undoLocalTradeLog(first.id).note).toBe("You changed NVDA after this trade, so Lyra only took the trade's shares off. Check its average cost.");
    expect(held()).toMatchObject({ quantity: 10, brokerageFee: 99 });
  });

  it('counts a change to the notes alone as no change, and keeps the reader\'s notes', async () => {
    const [first, second, third] = await three();
    addLocalHolding({ ...held()!, notes: 'mine' });
    for (const log of [third, second, first]) expect(undoLocalTradeLog(log.id)).toEqual({ ok: true });
    expect(held()).toEqual({ ...LOT, notes: 'mine' });
  });
});

describe('a stored copy that cannot be trusted', () => {
  const BAD = "Lyra could not read its copy of NVDA from before this trade, so check NVDA's average cost and purchase day.";

  it.each([
    ['not an object', 'NVDA'],
    ['another symbol', { ...LOT, symbol: 'AMD' }],
    ['no quantity', { ...LOT, quantity: 0 }],
    ['a quantity that is not a number', { ...LOT, quantity: 'ten' }],
    ['a negative average', { ...LOT, averageBuyPrice: -1 }],
  ])('treats a copy with %s as no copy, says so, and still undoes', async (_what, copy) => {
    addLocalHolding(LOT);
    const buy = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 5, price: 150 });
    setLog(buy!.id, { holding_before: copy });
    expect(undoLocalTradeLog(buy!.id)).toEqual({ ok: true, note: BAD });
    expect(held()).toMatchObject({ quantity: 10, notes: 'core' });
    expect(loadLocalTradeLogs().find((log) => log.id === buy!.id)?.status).toBe('undone');
  });

  it('treats a damaged after-copy the same way', async () => {
    addLocalHolding(LOT);
    const buy = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 5, price: 150 });
    setLog(buy!.id, { holding_after: { symbol: 'NVDA', quantity: Number.NaN } });
    expect(undoLocalTradeLog(buy!.id)).toEqual({ ok: true, note: BAD });
    expect(held()).toMatchObject({ quantity: 10 });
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
