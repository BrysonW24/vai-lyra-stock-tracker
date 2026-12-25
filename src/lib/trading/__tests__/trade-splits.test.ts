/** Share splits on a pretend trade, each sum worked out by hand. */
import { describe, expect, it } from 'vitest';
import type { Split } from '@/lib/holding-splits';
import { withResults } from '../paper-account-repo';
import { buyDay, heldInLaterShares, lastOpening, sharesBecame, sharesBecameBySale, type SplitsOf } from '../trade-splits';

const tenForOne = (date: string): Split => ({ date, factor: 10, label: '10-for-1' });
const has = (...splits: Split[]): SplitsOf => () => splits;
const unread: SplitsOf = () => null;

describe('how many shares one share became', () => {
  it('counts a split after the day the price paid is from, up to and including the day of the later price', () => {
    const onMonday = has(tenForOne('2026-12-07'));
    expect(sharesBecame('NVDA', '2026-11-23', '2026-12-04', onMonday)).toBe(1);
    expect(sharesBecame('NVDA', '2026-11-23', '2026-12-07', onMonday)).toBe(10);
    // The price paid on the day of the split is already in the new shares.
    expect(sharesBecame('NVDA', '2026-12-07', '2026-12-11', onMonday)).toBe(1);
    expect(sharesBecame('NVDA', '2026-11-23', '2026-12-11', has(tenForOne('2026-12-01'), { date: '2026-12-08', factor: 0.5, label: '1-for-2' }))).toBe(5);
  });

  it('is not known when the splits were not read, and needs no read when no day has passed', () => {
    expect(sharesBecame('NVDA', '2026-11-23', '2026-12-11', unread)).toBeNull();
    expect(sharesBecame('NVDA', '2026-12-11', '2026-12-11', unread)).toBe(1);
  });

  it('is not guessed for a sale that could be at a price from either side of the split', () => {
    const onMonday = has(tenForOne('2026-12-07'));
    // Sold on the Monday of the split: the price may be Monday's or Friday's.
    expect(sharesBecameBySale('NVDA', '2026-11-23', '2026-12-07T18:00:00Z', onMonday)).toBeNull();
    expect(sharesBecameBySale('NVDA', '2026-11-23', '2026-12-08T18:00:00Z', onMonday)).toBe(10);
    expect(sharesBecameBySale('NVDA', '2026-11-23', '2026-12-04T18:00:00Z', onMonday)).toBe(1);
  });

  it('counts a buy from the day its price is from, or the day of the buy when that was not kept', () => {
    const buy = { symbol: 'NVDA', quantity: 10, entry_time: '2026-12-07T14:00:00Z' };
    expect(buyDay({ ...buy, price_day: '2026-12-04' })).toBe('2026-12-04');
    expect(buyDay(buy)).toBe('2026-12-07');
    expect(buyDay({ symbol: 'NVDA', quantity: 10 })).toBeNull();
  });
});

describe('when the exchange last opened', () => {
  const opened = (now: string, exchange: 'US' | 'ASX') => new Date(lastOpening(new Date(now), exchange)).toISOString();

  it("is 9:30am in New York, summer or winter, and the session before's until then", () => {
    expect(opened('2026-12-11T18:00:00Z', 'US')).toBe('2026-12-11T14:30:00.000Z');
    expect(opened('2026-12-11T14:30:00Z', 'US')).toBe('2026-12-11T14:30:00.000Z');
    expect(opened('2026-12-11T14:29:00Z', 'US')).toBe('2026-12-10T14:30:00.000Z');
    expect(opened('2026-07-08T15:00:00Z', 'US')).toBe('2026-07-08T13:30:00.000Z');
  });

  it("is Friday's over a weekend, and the last trading day's on a holiday", () => {
    expect(opened('2026-12-13T18:00:00Z', 'US')).toBe('2026-12-11T14:30:00.000Z');
    expect(opened('2026-12-25T18:00:00Z', 'US')).toBe('2026-12-24T14:30:00.000Z');
  });

  it('is 10am in Sydney for the ASX, by its own day', () => {
    // 10:30am on Monday 14 December in Sydney, and 9:30am before it opens.
    expect(opened('2026-12-13T23:30:00Z', 'ASX')).toBe('2026-12-13T23:00:00.000Z');
    expect(opened('2026-12-13T22:30:00Z', 'ASX')).toBe('2026-12-10T23:00:00.000Z');
    expect(opened('2026-07-08T03:00:00Z', 'ASX')).toBe('2026-07-08T00:00:00.000Z');
  });
});

describe('a holding in the shares of a later day', () => {
  const held = { quantity: 10, average_price: 100 };
  const buy = (quantity: number, entry_price: number) => ({ symbol: 'NVDA', quantity, entry_price });

  it('is more shares at a lower price, for the same money', () => {
    expect(heldInLaterShares(held, [buy(10, 100)], [10])).toEqual({ quantity: 100, average_price: 10 });
    expect(heldInLaterShares(held, [buy(10, 100)], [1])).toBe(held);
  });

  it('works the average out again when buys are on both sides of the split', () => {
    // 10 at 100 became 100 at 10. With 20 bought at 12 that is 120 shares for 1,240.
    const both = heldInLaterShares({ quantity: 30, average_price: 1240 / 30 }, [buy(10, 100), buy(20, 12)], [10, 1])!;
    expect(both.quantity).toBe(120);
    expect(both.quantity * both.average_price).toBeCloseTo(1240, 6);
  });

  it('is not known when a split was not read, or the buys do not add up to the holding', () => {
    expect(heldInLaterShares(held, [buy(10, 100)], [null])).toBeNull();
    expect(heldInLaterShares({ quantity: 31, average_price: 41 }, [buy(10, 100), buy(20, 12)], [10, 1])).toBeNull();
  });
});

describe('a saved sale with no profit on it', () => {
  // 10 at US$100 with a fee of 1, sold at US$12 after a 10-for-1 split.
  const sale = { symbol: 'NVDA', quantity: 10, entry_price: 100, entry_time: '2026-11-23T15:00:00Z', price_day: '2026-11-23', fees: 1, exit_time: '2026-12-11T18:00:00Z', exit_price: 12, realised_pnl: null as number | null };

  it('is worked out once the splits are read: 100 shares bought at US$10', () => {
    // 1,200 less 1,000, less the fee of 1 to buy and the least fee, 3, to sell.
    expect(withResults([sale], 'USD', has(tenForOne('2026-12-07')))).toEqual({ rows: [{ ...sale, realised_pnl: 196 }], unknown: [] });
  });

  it('stays not known, and is named, while they are not', () => {
    expect(withResults([sale], 'USD', unread)).toEqual({ rows: [], unknown: ['NVDA'] });
  });

  it('leaves a profit that was saved exactly as it was saved', () => {
    const saved = { ...sale, realised_pnl: -884 };
    expect(withResults([saved], 'USD', has(tenForOne('2026-12-07')))).toEqual({ rows: [saved], unknown: [] });
  });
});
