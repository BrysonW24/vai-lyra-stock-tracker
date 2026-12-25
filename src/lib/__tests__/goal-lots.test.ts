/** Which purchase each share came from, for the goal's sums. Made-up shares, counted by hand. */
import { describe, expect, it } from 'vitest';
import type { HeldLot } from '@/lib/goal-backwards';
import { buysInTodaysShares, datedByPurchase, tellableBuys, type LoggedBuy } from '@/lib/goal-lots';
import type { PortfolioHolding } from '@/types/scanner';

const SINCE = '2026-02-01';
const FIRST = '2026-01-05';
const held = (quantity: number, boughtPrice: number, boughtOn = FIRST): HeldLot => ({ symbol: 'TST1', currency: 'USD', quantity, boughtPrice, boughtOn });
const gone = (quantity: number, boughtPrice: number, soldOn: string, over: Partial<HeldLot> = {}): HeldLot => ({ ...held(quantity, boughtPrice), soldOn, soldPrice: 150, atAverage: true, ...over });
const buy = (shares: number, price: number, day: string): LoggedBuy => ({ symbol: 'TST1', currency: 'USD', day, shares, price });
const said = (lots: HeldLot[], buys: LoggedBuy[]) => datedByPurchase(lots, buys, SINCE).map((lot) => [lot.quantity, lot.boughtOn, lot.boughtPrice, lot.soldOn ?? 'held']);

describe('the purchases logged since', () => {
  it('are not counted as held before they were bought: four sold, then four bought', () => {
    expect(said([held(10, 120), gone(4, 100, '2026-06-01')], [buy(4, 150, '2026-07-01')])).toEqual([
      [4, '2026-07-01', 150, 'held'], [6, FIRST, 120, 'held'], [4, FIRST, 100, '2026-06-01'],
    ]);
  });

  it('go on to the shares sold when more were bought than are left', () => {
    // 10, then 10 more at 200, then 15 sold.
    expect(said([held(5, 150), gone(15, 150, '2026-06-01')], [buy(10, 200, '2026-03-02')])).toEqual([
      [5, '2026-03-02', 200, 'held'], [5, '2026-03-02', 200, '2026-06-01'], [10, FIRST, 150, '2026-06-01'],
    ]);
  });

  it('leave the first purchase its own price when it was made in that time too', () => {
    // 10 at 100. 4 sold. 4 at 150, so 10 at an average of 120: 1,200 + 400 - 600 is 1,000 for the first 10.
    expect(said([held(10, 120, '2026-03-02'), gone(4, 100, '2026-06-01', { boughtOn: '2026-03-02' })], [buy(10, 100, '2026-03-02'), buy(4, 150, '2026-07-01')])).toEqual([
      [4, '2026-07-01', 150, 'held'], [6, '2026-03-02', 100, 'held'], [4, '2026-03-02', 100, '2026-06-01'],
    ]);
  });

  it('of shares bought again after all were sold stay with the new holding', () => {
    const lots = [held(5, 200, '2026-08-03'), gone(10, 100, '2026-06-01')];
    expect(datedByPurchase(lots, [buy(5, 200, '2026-08-03')], SINCE)).toEqual(expect.arrayContaining(lots));
    expect(datedByPurchase(lots, [buy(5, 200, '2026-08-03')], SINCE)).toHaveLength(2);
  });

  it.each([
    ['more were logged than there are', [held(5, 100), gone(5, 100, '2026-06-01')], [buy(20, 100, '2026-03-02')]],
    ['one was made after the last share was sold', [gone(10, 100, '2026-06-01')], [buy(4, 100, '2026-07-01')]],
    ['none was logged', [held(5, 100), gone(5, 100, '2026-06-01')], []],
  ])('change nothing when %s', (_when, lots, buys) => {
    expect(datedByPurchase(lots, buys, SINCE)).toEqual(lots);
  });

  it('leave a broker file’s sale and a holding with no day as they are', () => {
    const file = gone(10, 100, '2026-06-01', { atAverage: undefined });
    const noDay = { ...held(5, 100), boughtOn: null };
    expect(datedByPurchase([noDay, file], [buy(4, 100, '2026-03-02')], SINCE)).toEqual([noDay, file]);
  });

  it('are counted in today’s shares when logged before a split, and left as typed when logged in the new ones', () => {
    // 10 for 1 in June. In today's shares it closed at 14 in March and at 15 in July.
    const splits = { TST1: { splits: [{ date: '2026-06-02', factor: 10, label: '10-for-1' }], closes: { '2026-03-02': 14, '2026-07-01': 15 } } };
    const other = { ...buy(3, 50, '2026-03-02'), symbol: 'TST2' };
    const today = '2026-12-24';
    expect(buysInTodaysShares([buy(10, 140, '2026-03-02'), buy(20, 14, '2026-03-02'), buy(5, 15, '2026-07-01'), other], splits, today)).toEqual([
      buy(100, 14, '2026-03-02'), buy(20, 14, '2026-03-02'), buy(5, 15, '2026-07-01'), other,
    ]);
    // 45 is neither 140 nor 14: no purchase of that share is told apart, and other shares' still are.
    expect(buysInTodaysShares([buy(10, 45, '2026-03-02'), buy(5, 15, '2026-07-01'), other], splits, today)).toEqual([other]);
  });

  it('are not told apart in a share held in two rows, or one that split', () => {
    const row = (over: Partial<PortfolioHolding> = {}) => ({ symbol: 'TST1', quantity: 5, ...over }) as PortfolioHolding;
    const buys = [buy(4, 100, '2026-03-02')];
    expect(tellableBuys(buys, [row()])).toEqual(buys);
    expect(tellableBuys(buys, [])).toEqual(buys);
    expect(tellableBuys(buys, [row(), row()])).toEqual([]);
    expect(tellableBuys(buys, [row({ splitNote: 'TST1 split 10-for-1' })])).toEqual([]);
  });
});
