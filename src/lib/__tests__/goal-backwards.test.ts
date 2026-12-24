import { describe, expect, it } from 'vitest';
import { addDays, addMonths, daysBetween } from '../goal';
import { goingBackwards, type HeldLot, type PriceBook } from '../goal-backwards';

const TODAY = '2027-06-30';
const lot = (over: Partial<HeldLot> = {}): HeldLot => ({ symbol: 'TST1', currency: 'AUD', quantity: 100, boughtPrice: 100, boughtOn: '2025-01-01', ...over });
/** A price by how many days ago the day was. */
const book = (prices: Record<string, (daysAgo: number) => number | null>, rates: Record<string, number | null> = { AUD: 1, USD: 1.5 }): PriceBook => ({
  priceOn: (symbol, day) => prices[symbol]?.(daysBetween(day, TODAY)!) ?? null,
  rate: (currency) => rates[currency] ?? null,
});
const flat = () => 100;
/** Level until `days` ago, then falling a fifth of a dollar a day: about 6% a month. */
const fallingFor = (days: number) => (ago: number) => 100 - 0.2 * Math.max(0, days - ago);
const state = (prices: (ago: number) => number | null, lots = [lot()]) => goingBackwards(lots, book({ TST1: prices }), TODAY).state;

describe('days and months', () => {
  it('count back across short months and years', () => {
    expect(addMonths('2027-03-31', -1)).toBe('2027-02-28');
    expect(addMonths('2027-01-15', -2)).toBe('2026-11-15');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addMonths('not a day', 1)).toBeNull();
  });
});

describe('the colour', () => {
  it('is none when shares are level, rising, or nobody holds any', () => {
    expect(state(flat)).toBe('neutral');
    expect(state((ago) => 200 - ago / 10)).toBe('neutral');
    expect(goingBackwards([], book({}), TODAY)).toEqual({ state: 'neutral' });
  });

  it('is none for a fall that has not lasted: last week’s month was fine', () => {
    expect(state(fallingFor(8))).toBe('neutral');
  });

  it('turns amber when the month to today and the month to a week ago both lost more than 1%', () => {
    expect(state(fallingFor(20))).toBe('amber');
  });

  it('is none at exactly 1%, and amber just past it', () => {
    const drop = (to: number) => (ago: number) => (ago >= 20 ? 100 : to);
    expect(state(drop(99))).toBe('neutral');
    expect(state(drop(98.9))).toBe('amber');
  });

  it('turns red when each of the last three months lost more than 1%, and not at two', () => {
    expect(state(fallingFor(100))).toBe('red');
    expect(state(fallingFor(50))).toBe('amber');
  });

  it('once amber, stays amber until a month ends level, not merely better than 1%', () => {
    // Fell 5%, then came most of the way back: the month to today is down 0.5%.
    const recovering = (end: number) => (ago: number) => (ago > 40 ? 105 : ago >= 25 ? 100 : ago > 0 ? 95 : end);
    expect(state(recovering(99.5))).toBe('amber');
    expect(state(recovering(100))).toBe('neutral');
    // Down 0.5% with no amber before it is not amber.
    expect(state((ago) => (ago > 0 ? 100 : 99.5))).toBe('neutral');
  });
});

describe('what counts', () => {
  const drop = (ago: number) => (ago >= 20 ? 100 : 98);

  it('counts a purchase during the month at what was paid, so it cannot make a small fall look large', () => {
    // 2% off 100 shares is A$200. With A$90,000 bought since, that is under 1% of what they had in.
    const bought = lot({ symbol: 'TST2', quantity: 900, boughtOn: '2027-06-12' });
    expect(goingBackwards([lot()], book({ TST1: drop }), TODAY).state).toBe('amber');
    expect(goingBackwards([lot(), bought], book({ TST1: drop, TST2: flat }), TODAY).state).toBe('neutral');
  });

  it('counts sold shares up to the day they were sold, and no later', () => {
    const sold = (soldPrice: number) => lot({ soldOn: '2027-06-20', soldPrice });
    // The price fell after they sold: not their loss.
    expect(state(drop, [sold(100)])).toBe('neutral');
    expect(goingBackwards([sold(90)], book({ TST1: () => 100 }), TODAY)).toMatchObject({ state: 'amber', reasons: [{ symbol: 'TST1', change: -1000 }] });
    // Sold before the month began: not part of it.
    expect(state(drop, [lot({ soldOn: '2027-01-05', soldPrice: 1 })])).toBe('neutral');
  });

  it('names the one or two that took most off, compared in one currency and shown in their own', () => {
    const lots = [
      lot({ symbol: 'TST1' }), // A$200 off
      lot({ symbol: 'TST2', currency: 'USD' }), // US$180 off, A$270
      lot({ symbol: 'TST3', quantity: 10 }), // A$20 off
      lot({ symbol: 'TST4' }), // up
    ];
    const found = goingBackwards(lots, book({ TST1: drop, TST2: (ago) => (ago >= 20 ? 100 : 98.2), TST3: drop, TST4: (ago) => 101 - ago / 1000 }), TODAY);
    expect(found).toMatchObject({ state: 'amber', reasons: [{ symbol: 'TST2', currency: 'USD', change: -180 }, { symbol: 'TST1', currency: 'AUD', change: -200 }] });
  });

  it('says how far the month is down', () => {
    expect(goingBackwards([lot()], book({ TST1: drop }), TODAY)).toMatchObject({ changePct: -2 });
  });
});

describe('what cannot be read', () => {
  const two = [lot(), lot({ symbol: 'TST2' })];
  it.each([
    ['a price', two, { TST1: fallingFor(100), TST2: () => null }, undefined, 'price'],
    ['an old price', two, { TST1: fallingFor(50), TST2: (ago: number) => (ago > 33 ? null : 100) }, undefined, 'price'],
    ['a buy date', [lot(), lot({ symbol: 'TST2', boughtOn: null })], { TST1: fallingFor(100), TST2: flat }, undefined, 'buy date'],
    ['a sale price', [lot(), lot({ symbol: 'TST2', soldOn: '2027-06-20', soldPrice: null })], { TST1: fallingFor(100), TST2: flat }, undefined, 'price'],
    ['a currency rate', [lot(), lot({ symbol: 'TST2', currency: 'EUR' })], { TST1: fallingFor(100), TST2: flat }, undefined, 'currency rate'],
  ] as const)('%s means no colour, and names the share', (_what, lots, prices, _rates, missing) => {
    expect(goingBackwards(lots, book(prices), TODAY)).toEqual({ state: 'unreadable', symbol: 'TST2', missing });
  });
});
