/** A buy made after a share split, into a holding saved before it, and what the holding is read as from then on. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdingSplit, type SplitActions } from '@/lib/holding-splits';
import { addLocalHolding, loadLocalHoldings, saveLocalHoldings, type LocalHolding } from '@/lib/local-portfolio';
import { addLocalTradeLog, loadLocalTradeLogs, undoLocalTradeLog } from '@/lib/local-trades';
import { soldShares } from '@/lib/true-return/sold-shares';
import type { requestHoldingActions } from '@/lib/request-holding-actions';

const read = vi.hoisted(() => ({ splits: vi.fn(), price: 124 }));
vi.mock('@/lib/request-holding-actions', () => ({ requestHoldingActions: read.splits as typeof requestHoldingActions }));

const TODAY = '2026-12-24';
const nvda: SplitActions = {
  splits: [{ date: '2024-06-10', factor: 10, label: '10-for-1' }],
  closes: { '2024-01-10': 54, '2024-07-01': 124 },
};
const saved: LocalHolding = { symbol: 'NVDA', quantity: 10, averageBuyPrice: 540, purchaseDate: '2024-01-10' };

const held = () => loadLocalHoldings().find((row) => row.symbol === 'NVDA');
const readsAs = (now = held()!) => holdingSplit({ purchaseDate: now.purchaseDate, averagePrice: now.averageBuyPrice, countedOn: now.countedOn }, nvda, TODAY);

/** Every trade is logged a minute after the last, in Sydney's afternoon of 24 December. */
let minute = 0;
async function trade(side: 'buy' | 'sell', shares: number, price: number, tradedOn?: string) {
  vi.setSystemTime(Date.UTC(2026, 11, 24, 2, (minute += 1)));
  const said: string[] = [];
  const log = await addLocalTradeLog({ side, symbol: 'NVDA', notional: 0, shares, price, tradedOn, onRefused: (words) => said.push(words), onNotice: (words) => said.push(words) });
  return { log, said: said.join(' ') };
}

beforeEach(() => {
  minute = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  const store = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key) },
    dispatchEvent: () => true,
  });
  read.price = 124;
  vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ valid: true, price: read.price }) })));
  read.splits.mockReset().mockResolvedValue({ NVDA: nvda });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a buy after a split, into shares saved before it', () => {
  it('adds to today\'s count, says so, and leaves the right number to sell', async () => {
    saveLocalHoldings([saved]);
    const { log, said } = await trade('buy', 5, 124, '2024-07-01');
    expect(log).toMatchObject({ quantity_delta: 5, split_factor: 10 });
    expect(held()!.quantity).toBe(105);
    expect(held()!.averageBuyPrice).toBeCloseTo((5400 + 620) / 105, 9);
    expect(said).toContain('your 10 saved shares were counted as 100 and you hold 105 now.');
    expect((await trade('sell', 150, 124)).said).toBe('You hold 105 NVDA, so you cannot sell 150.');
    await trade('sell', 20, 124);
    expect(held()!.quantity).toBe(85);
  });

  it('is not converted again when later buys bring the average near the old price', async () => {
    saveLocalHoldings([saved]);
    read.price = 540;
    await trade('buy', 5, 540);
    // 540 is also what the old shares cost, so an undated buy at that price is taken as today's: it is today's price.
    expect(held()!.quantity).toBe(105);
    await trade('buy', 2000, 540);
    const guess = holdingSplit({ purchaseDate: '2024-01-10', averagePrice: held()!.averageBuyPrice }, nvda, TODAY);
    expect(guess).toMatchObject({ state: 'before' });
    expect(readsAs()).toBeNull();
    await trade('sell', 5, 540);
    expect(held()!.quantity).toBe(2100);
  });

  it('is undone to the holding exactly as it was saved', async () => {
    saveLocalHoldings([saved]);
    const { log } = await trade('buy', 5, 124);
    expect(undoLocalTradeLog(log!.id).ok).toBe(true);
    expect(held()).toEqual(saved);
  });

  it('stays in the old shares when the buy was made before the split', async () => {
    saveLocalHoldings([saved]);
    const { log } = await trade('buy', 5, 540, '2024-01-10');
    expect(log).not.toHaveProperty('split_factor');
    expect(held()).toEqual({ ...saved, quantity: 15 });
    expect(readsAs()).toMatchObject({ state: 'before' });
  });

  it('adds to the count as saved when the splits cannot be read', async () => {
    saveLocalHoldings([saved]);
    read.splits.mockResolvedValue(null);
    await trade('buy', 5, 124);
    expect(held()!.quantity).toBe(15);
    expect(held()).not.toHaveProperty('countedOn');
  });
});

describe('the day a holding was counted', () => {
  const counted: LocalHolding = { ...saved, quantity: 105, averageBuyPrice: 400, countedOn: '2024-07-01' };

  it('is kept when only the note, the fee or the day is changed, and dropped with new figures', () => {
    const { countedOn, ...form } = counted;
    saveLocalHoldings([counted]);
    addLocalHolding({ ...form, notes: 'long term', brokerageFee: 9 });
    expect(held()).toMatchObject({ countedOn, notes: 'long term' });
    addLocalHolding({ ...form, quantity: 90 });
    expect(held()).not.toHaveProperty('countedOn');
  });

  it('leaves only a split since then to convert, whatever the average looks like', () => {
    expect(readsAs(counted)).toBeNull();
    const again = { ...nvda, splits: [...nvda.splits, { date: '2026-03-02', factor: 2, label: '2-for-1' }] };
    expect(holdingSplit({ purchaseDate: counted.purchaseDate, averagePrice: 400, countedOn: counted.countedOn }, again, TODAY)).toMatchObject({ state: 'before', factor: 2 });
    expect(holdingSplit({ averagePrice: 400, countedOn: counted.countedOn }, again, TODAY)).toMatchObject({ state: 'before', factor: 2 });
  });
});

describe('what the return counts after such buys', () => {
  it('matches an exact count over made-up histories', async () => {
    let seed = 7;
    const next = (below: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % below;
    for (let run = 0; run < 60; run++) {
      minute = 0;
      window.localStorage.removeItem('lyra.trades.logs');
      saveLocalHoldings([]);
      const old = 1 + next(20);
      await trade('buy', old, 540, '2024-01-10');
      // Counted by hand in today's shares, oldest first.
      const lots = [{ shares: old * 10, price: 54 }];
      let soldCost = 0;
      for (let step = 0; step < 6; step++) {
        read.price = [60, 124, 300, 700][next(4)]!;
        const have = lots.reduce((sum, lot) => sum + lot.shares, 0);
        if (next(2) || have <= 1) {
          const shares = 1 + next(400);
          await trade('buy', shares, read.price);
          lots.push({ shares, price: read.price });
        } else {
          let left = 1 + next(have - 1);
          await trade('sell', left, read.price);
          while (left > 0) {
            const taken = Math.min(left, lots[0]!.shares);
            soldCost += taken * lots[0]!.price;
            lots[0]!.shares -= taken;
            left -= taken;
            if (!lots[0]!.shares) lots.shift();
          }
        }
        expect(held()!.quantity).toBeCloseTo(lots.reduce((sum, lot) => sum + lot.shares, 0), 6);
      }
      const { parcels, leftOut, kept } = soldShares(loadLocalTradeLogs(), loadLocalHoldings(), { NVDA: nvda }, TODAY);
      expect(leftOut).toEqual([]);
      expect(kept.NVDA!.reduce((sum, lot) => sum + lot.shares, 0)).toBeCloseTo(held()!.quantity, 6);
      expect(kept.NVDA!.reduce((sum, lot) => sum + lot.cost, 0)).toBeCloseTo(lots.reduce((sum, lot) => sum + lot.shares * lot.price, 0), 4);
      expect(parcels.reduce((sum, parcel) => sum + parcel.cost, 0)).toBeCloseTo(soldCost, 4);
      for (const parcel of parcels) expect(parcel.sharesToday).toBe(parcel.shares);
    }
  });
});
