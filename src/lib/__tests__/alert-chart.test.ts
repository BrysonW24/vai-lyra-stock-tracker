import { describe, expect, it } from 'vitest';
import { alertLines, movesFrom } from '@/lib/alert-chart';
import type { PortfolioHolding } from '@/types/scanner';

const STEPS = [-20, -15, -10, -5, 5, 10, 15, 20];
const money = (price: number) => `$${price.toFixed(2)}`;
const lines = (over: Partial<Parameters<typeof alertLines>[0]> = {}) =>
  alertLines({ closes: [98, 101, 100, 102], startName: 'Added', startPrice: 100, steps: STEPS, level: null, money, ...over });

describe('the lines on the alerts sheet', () => {
  it('draws the next move each way and the start, not all eight', () => {
    const { levels, alerts, off } = lines();
    expect(levels.map(({ name }) => name)).toEqual(['+5%', '-5%', 'Added']);
    expect(alerts).toEqual([{ side: 'above', price: 105 }, { side: 'below', price: 95 }]);
    expect(off).toEqual([]);
  });

  it('moves on to the step the price has not passed', () => {
    const { levels } = lines({ closes: [104, 108, 107] });
    expect(levels.map(({ name }) => name)).toContain('+10%');
    expect(levels.map(({ name }) => name)).not.toContain('+5%');
  });

  it('shades nothing above once every step up is passed', () => {
    expect(lines({ closes: [128, 131, 130] }).alerts.every(({ side }) => side === 'below')).toBe(true);
  });

  it('shades a level on the side the price is not on', () => {
    expect(lines({ steps: [], level: 104 }).alerts).toEqual([{ side: 'above', price: 104 }]);
    expect(lines({ steps: [], level: 97 }).alerts).toEqual([{ side: 'below', price: 97 }]);
  });

  it('starts one shaded part a side, at the alert that fires first', () => {
    const { levels, alerts } = lines({ level: 103 });
    expect(alerts[0]).toEqual({ side: 'above', price: 103 });
    expect(levels.map(({ name }) => name)).toEqual(['+5%', '-5%', '$103', 'Added']);
  });

  it('names a level too long for the margin in one word', () => {
    expect(lines({ closes: [12300, 12330], steps: [], startPrice: undefined, level: 12345.5 }).levels).toEqual([{ name: 'Level', price: 12345.5 }]);
  });

  it('has room for a US price in whole dollars, and says Level for one with cents', () => {
    const us = (price: number) => `US$${price.toFixed(2)}`;
    expect(lines({ money: us, steps: [], level: 97 }).levels[0]).toEqual({ name: 'US$97', price: 97 });
    expect(lines({ money: us, steps: [], level: 97.5 }).levels[0]).toEqual({ name: 'Level', price: 97.5 });
  });

  it('says a far level is off the chart and does not flatten the price for it', () => {
    const { levels, alerts, off, low } = lines({ steps: [], level: 40 });
    expect(levels.map(({ name }) => name)).toEqual(['Added']);
    expect(alerts).toEqual([]);
    expect(off).toEqual([{ name: '$40', price: 40 }]);
    expect(low).toBe(98);
  });

  it('draws no move without a price to measure it from', () => {
    expect(lines({ startPrice: undefined })).toMatchObject({ levels: [], alerts: [] });
  });
});

describe('what a holding is measured from', () => {
  const lot = { symbol: 'NVDA', quantity: 10, averagePrice: 100, currency: 'USD' } as PortfolioHolding;

  it('counts brokerage over every lot, as the scanner does', () => {
    expect(movesFrom([{ ...lot, brokerageFee: 10 }, { ...lot, averagePrice: 120, brokerageFee: 30 }], 'NVDA', 'USD')).toBe(112);
  });

  it('is unknown when what was paid is', () => {
    expect(movesFrom([{ ...lot, averagePrice: Number.NaN }], 'NVDA', 'USD')).toBeUndefined();
    expect(movesFrom([], 'NVDA', 'USD')).toBeUndefined();
  });
});
