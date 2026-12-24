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
  closes: { '2024-01-10': 54, '2024-03-01': 82, '2024-07-01': 124 },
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
    expect(said).toContain('your 10 saved shares were counted as 100. You hold 105 now.');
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

describe('a trade dated before the split, logged after the holding was counted in today\'s shares', () => {
  const count = async () => {
    saveLocalHoldings([saved]);
    await trade('buy', 5, 124, '2024-07-01');
  };

  it('is brought into today\'s shares for the same money, and says so', async () => {
    await count();
    const sale = await trade('sell', 4, 820, '2024-03-01');
    expect(held()!.quantity).toBe(65);
    expect(sale.log).toMatchObject({ quantity_delta: -40, fill_price: 82, notional_value: 3280, traded_on: '2024-03-01' });
    expect(sale.said).toContain('after this trade, so its 4 shares were counted as 40. You hold 65 now.');
    await count();
    await trade('buy', 4, 540, '2024-01-10');
    expect(held()!.quantity).toBe(145);
    expect(held()!.averageBuyPrice).toBeCloseTo((5400 + 620 + 2160) / 145, 9);
  });

  it('is refused for more than is held, in today\'s shares, and undone whole', async () => {
    await count();
    const before = held();
    const over = await trade('sell', 11, 820, '2024-03-01');
    expect(over.log).toBeNull();
    expect(over.said).toContain('its 11 shares were counted as 110. You hold 105 NVDA, so you cannot sell 110.');
    const { log } = await trade('sell', 4, 820, '2024-03-01');
    expect(undoLocalTradeLog(log!.id).ok).toBe(true);
    expect(held()).toEqual(before);
  });

  it('is counted so beside shares bought after the split, and the holding is not converted later for its older day', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 100, averageBuyPrice: 124, purchaseDate: '2024-07-01' }]);
    await trade('buy', 4, 540, '2024-01-10');
    expect(held()).toMatchObject({ quantity: 140, purchaseDate: '2024-01-10' });
    expect(readsAs()).toBeNull();
  });

  it('keeps the value of a holding whose purchase day moves back, when the trade was typed in today\'s shares', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 100, averageBuyPrice: 180, purchaseDate: '2026-12-01' }]);
    await trade('buy', 10, 54, '2024-01-10');
    expect(held()).toMatchObject({ quantity: 110, purchaseDate: '2024-01-10' });
    expect(readsAs()).toBeNull();
  });

  it('says so when the price fits neither side of the split, and counts it as typed', async () => {
    await count();
    const { said } = await trade('buy', 4, 200, '2024-01-10');
    expect(held()!.quantity).toBe(109);
    expect(said).toContain('its price does not say if its 4 shares were typed before or after that, so Lyra counted 4. Check your NVDA shares on Portfolio.');
  });

  it('speaks of one share as one', async () => {
    await count();
    expect((await trade('sell', 1, 820, '2024-03-01')).said).toContain('so its 1 share was counted as 10.');
    saveLocalHoldings([{ ...saved, quantity: 1 }]);
    expect((await trade('buy', 5, 124)).said).toContain('so your 1 saved share was counted as 10.');
  });

  it('keeps today\'s shares when the price says it was typed in them', async () => {
    await count();
    await trade('sell', 40, 82, '2024-03-01');
    expect(held()!.quantity).toBe(65);
  });
});

describe('two splits', () => {
  /** Four for one in 2021, then ten for one in 2024. Closes are in today's shares. */
  const twice: SplitActions = {
    splits: [{ date: '2021-07-20', factor: 4, label: '4-for-1' }, ...nvda.splits],
    closes: { '2020-01-10': 6, '2022-03-01': 24, '2024-07-01': 124 },
  };
  beforeEach(() => {
    read.splits.mockResolvedValue({ NVDA: twice });
    saveLocalHoldings([]);
  });

  it('counts a trade made between them by the second alone, and the oldest shares by both', async () => {
    await trade('buy', 10, 240, '2020-01-10');
    await trade('sell', 5, 240, '2022-03-01');
    expect(held()).toMatchObject({ quantity: 350, averageBuyPrice: 6 });
    await trade('buy', 3, 240, '2022-03-01');
    expect(held()!.quantity).toBe(380);
    await trade('sell', 80, 124, '2024-07-01');
    expect(held()!.quantity).toBe(300);
    const { parcels, leftOut, kept } = soldShares(loadLocalTradeLogs(), loadLocalHoldings(), { NVDA: twice }, TODAY);
    expect(leftOut).toEqual([]);
    expect(parcels.map(({ sharesToday, cost, worth, soldOn }) => ({ sharesToday, cost, worth, soldOn }))).toEqual([
      { sharesToday: 50, cost: 300, worth: 1200, soldOn: '2022-03-01' },
      { sharesToday: 80, cost: 480, worth: 9920, soldOn: '2024-07-01' },
    ]);
    expect(kept.NVDA!.reduce((sum, lot) => sum + lot.cost, 0)).toBeCloseTo(270 * 6 + 30 * 24, 6);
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
          // With no day a buy has no purchase day, and its sale is named and not costed (sold-shares.test.ts).
          await trade('buy', shares, read.price, TODAY);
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
