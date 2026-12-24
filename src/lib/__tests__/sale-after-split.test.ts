/** A sale made after a share split, from a holding saved before it. The saved count is in the shares of that day. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdingSplit, splitDays, type HoldingSplit, type SplitActions } from '@/lib/holding-splits';
import { loadLocalHoldings, saveLocalHoldings, type LocalHolding } from '@/lib/local-portfolio';
import { loadLocalTradeLogs, undoLocalTradeLog, addLocalTradeLog } from '@/lib/local-trades';
import { soldShares } from '@/lib/true-return/sold-shares';
import type { requestHoldingActions } from '@/lib/request-holding-actions';

const read = vi.hoisted(() => ({ splits: vi.fn() }));
vi.mock('@/lib/request-holding-actions', () => ({ requestHoldingActions: read.splits as typeof requestHoldingActions }));

/** NVDA's ten new shares for each old one, with closes restated as the price record gives them. */
const nvda: SplitActions = {
  splits: [{ date: '2024-06-10', factor: 10, label: '10-for-1' }],
  closes: { '2024-01-10': 54, '2024-03-01': 82, '2024-07-01': 124 },
};
const tenForOne: HoldingSplit = { state: 'before', factor: 10, splits: nvda.splits };
const saved: LocalHolding = { symbol: 'NVDA', quantity: 10, averageBuyPrice: 540, brokerageFee: 9, purchaseDate: '2024-01-10' };

const held = () => loadLocalHoldings().find((row) => row.symbol === 'NVDA');
const hold = (patch: Partial<LocalHolding> = {}) => saveLocalHoldings([{ ...saved, ...patch }]);

/** Logs the sale and gives what was said about it. */
async function sell(shares: number, price: number, tradedOn?: string) {
  const said: string[] = [];
  const log = await addLocalTradeLog({ side: 'sell', symbol: 'NVDA', notional: 0, shares, price, tradedOn, onRefused: (words) => said.push(words), onNotice: (words) => said.push(words) });
  return { log, said: said.join(' ') };
}

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key) },
    dispatchEvent: () => true,
  });
  vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ valid: true, price: 180 }) })));
  read.splits.mockReset().mockResolvedValue({ NVDA: nvda });
});
afterEach(() => vi.unstubAllGlobals());

describe('a sale after a split, from shares saved before it', () => {
  it('is logged for more shares than were saved, and leaves today\'s count at the same money paid', async () => {
    hold();
    const { log, said } = await sell(50, 180);
    expect(log).toMatchObject({ quantity_delta: -50, fill_price: 180, split_factor: 10 });
    expect(held()).toMatchObject({ quantity: 50, averageBuyPrice: 54, brokerageFee: 9, purchaseDate: '2024-01-10' });
    expect(said).toBe(`NVDA split ${splitDays(tenForOne)}, after you bought, so your 10 saved shares were counted as 100. You hold 50 now.`);
  });

  it('does not close the holding when the saved number of shares is sold', async () => {
    hold();
    await sell(10, 180);
    expect(held()!.quantity).toBe(90);
  });

  it('leaves a holding the split rules read as today\'s shares, so it is never converted twice', async () => {
    hold();
    await sell(50, 180);
    const now = held()!;
    expect(holdingSplit({ purchaseDate: now.purchaseDate, averagePrice: now.averageBuyPrice }, nvda, '2026-12-24')).toMatchObject({ state: 'after' });
    const { log } = await sell(20, 180);
    expect(log).not.toHaveProperty('split_factor');
    expect(held()!.quantity).toBe(30);
  });

  it('closes the holding when every share is sold, and refuses more, saying the count held', async () => {
    hold();
    const over = await sell(150, 180);
    expect(over.log).toBeNull();
    expect(over.said).toBe('You hold 100 NVDA, so you cannot sell 150.');
    expect(held()).toEqual(saved);
    await sell(100, 180);
    expect(held()).toBeUndefined();
  });

  it('goes back to exactly what was saved when it is undone', async () => {
    hold();
    const { log } = await sell(50, 180);
    expect(undoLocalTradeLog(log!.id)).toEqual({ ok: true });
    expect(held()).toEqual(saved);
  });
});

describe('two sales at once, as from two tabs', () => {
  it('converts the holding once and takes both off', async () => {
    hold();
    const [first, second] = await Promise.all([sell(10, 180), sell(20, 180)]);
    expect(held()).toMatchObject({ quantity: 70, averageBuyPrice: 54 });
    expect([first.log?.split_factor, second.log?.split_factor].filter(Boolean)).toEqual([10]);
  });

  it('refuses the one that is more than the other left', async () => {
    hold();
    const both = await Promise.all([sell(60, 180), sell(60, 180)]);
    expect(both.filter(({ log }) => log)).toHaveLength(1);
    expect(both.map(({ said }) => said)).toContain('You hold 40 NVDA, so you cannot sell 60.');
    expect(held()!.quantity).toBe(40);
  });
});

describe('what the return counts after such a sale', () => {
  const buy = (shares: number, price: number, on: string) => addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares, price, fee: 9, tradedOn: on });
  const counted = () => soldShares(loadLocalTradeLogs(), loadLocalHoldings(), { NVDA: nvda }, '2026-12-24');
  /** The trades are told apart by the time they were logged. */
  let minute = 0;
  const tick = () => vi.setSystemTime(Date.UTC(2026, 11, 24, 1, (minute += 1)));
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }));
  afterEach(() => void vi.useRealTimers());

  it('costs the sale and keeps the rest, whether it is smaller or larger than the saved count', async () => {
    for (const shares of [5, 10, 50, 100]) {
      saveLocalHoldings([]);
      window.localStorage.removeItem('lyra.trades.logs');
      tick();
      await buy(10, 540, '2024-01-10');
      tick();
      await sell(shares, 180);
      const { parcels, leftOut, kept } = counted();
      expect(leftOut).toEqual([]);
      expect(parcels).toHaveLength(1);
      expect(parcels[0]).toMatchObject({ shares, sharesToday: shares, boughtOn: '2024-01-10', worth: shares * 180 });
      expect(parcels[0]!.cost).toBeCloseTo((5409 * shares) / 100, 6);
      const rest = kept.NVDA?.[0];
      expect(rest?.shares ?? 0).toBeCloseTo(100 - shares, 6);
      expect(rest?.cost ?? 0).toBeCloseTo((5409 * (100 - shares)) / 100, 6);
    }
  });

  it('follows two purchases and a second sale, and adds up to the holding and to what was paid', async () => {
    tick();
    await buy(10, 540, '2024-01-10');
    tick();
    await buy(3, 560, '2024-01-10');
    tick();
    await sell(4, 180);
    tick();
    await sell(110, 180);
    const { parcels, leftOut, kept } = counted();
    expect(leftOut).toEqual([]);
    expect(kept.NVDA!.reduce((sum, lot) => sum + lot.shares, 0)).toBeCloseTo(held()!.quantity, 6);
    expect(held()!.quantity).toBeCloseTo(16, 6);
    const total = [...parcels, ...kept.NVDA!].reduce((sum, { cost }) => sum + cost, 0);
    expect(total).toBeCloseTo(10 * 540 + 3 * 560 + 18, 6);
  });
});

describe('a sale that is not converted', () => {
  it('stays in old shares when its day is before the split', async () => {
    hold();
    const { log } = await sell(4, 820, '2024-03-01');
    expect(log).not.toHaveProperty('split_factor');
    expect(held()).toMatchObject({ quantity: 6, averageBuyPrice: 540 });
  });

  it('stays in old shares when it has no day and its price is from before the split', async () => {
    hold();
    await sell(4, 1200);
    expect(held()).toMatchObject({ quantity: 6, averageBuyPrice: 540 });
    expect((await sell(8, 1200)).said).toBe('You hold 6 NVDA, so you cannot sell 8.');
  });

  it('goes by the saved count when the holding is already in today\'s shares, or nothing split', async () => {
    hold({ quantity: 100, averageBuyPrice: 54 });
    expect((await sell(30, 180)).said).toBe('');
    expect(held()!.quantity).toBe(70);
    read.splits.mockResolvedValue({ NVDA: { splits: [], closes: {} } });
    hold();
    await sell(3, 180);
    expect(held()!.quantity).toBe(7);
  });

  it('goes by the saved count when the splits cannot be read', async () => {
    for (const answer of [null, { NVDA: null }, { NVDA: { ...nvda, splits: [], splitsKnown: false } }]) {
      read.splits.mockResolvedValue(answer);
      hold();
      await sell(3, 180);
      expect(held()).toMatchObject({ quantity: 7, averageBuyPrice: 540 });
    }
    read.splits.mockRejectedValue(new Error('offline'));
    hold();
    expect((await sell(50, 180)).said).toBe('You hold 10 NVDA, so you cannot sell 50.');
  });

  it('says why when it cannot be told which side of the split the holding was saved on', async () => {
    hold({ purchaseDate: undefined });
    const { log, said } = await sell(50, 180);
    expect(log).toBeNull();
    expect(said).toBe(`You have 10 NVDA saved, and NVDA split ${splitDays(tenForOne)}. Lyra can't tell if your saved shares are from before that. Check them on Portfolio, then log this sale.`);
  });

  it('does not wait for splits on a first buy, which has nothing saved to convert', async () => {
    await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 1, price: 180 });
    expect(read.splits).not.toHaveBeenCalled();
    expect(loadLocalTradeLogs()).toHaveLength(1);
  });
});
