import { describe, expect, it } from 'vitest';
import { LEAST_STRETCHES, monthEnds, rangeLines, replayPlan, type IndexHistory, type RangePlan } from '../goal-range';

/** A made-up index: `moves` are monthly factors, the first applied in Jan 1990. */
function index(moves: number[], over: Partial<IndexHistory> = {}): IndexHistory {
  let value = 100;
  const months = [{ month: '1989-12', value }];
  moves.forEach((move, i) => {
    value *= move;
    months.push({ month: `${1990 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`, value });
  });
  return { name: 'Sample 500', currency: 'USD', dividends: 'before_tax', months, ...over };
}
const steady = (n: number, factor: number) => new Array<number>(n).fill(factor);
const uneven = (n: number) => Array.from({ length: n }, (_, i) => 1 + 0.04 * Math.sin(i * 1.7) + 0.005);
const plan = (over: Partial<RangePlan> = {}): RangePlan => ({ startAmount: 1000, monthlyAddition: 0, months: 12, target: null, ...over });

describe('monthEnds', () => {
  it('keeps the last close of each month and leaves the newest month off', () => {
    expect(monthEnds(['2020-01-30', '2020-01-31', '2020-02-03', '2020-02-28', '2020-03-02'], [1, 2, 3, 4, 5])).toEqual([
      { month: '2020-01', value: 2 },
      { month: '2020-02', value: 4 },
    ]);
  });
  it('crosses a year end', () => {
    expect(monthEnds(['2019-12-31', '2020-01-31', '2020-02-03'], [1, 2, 3])).toHaveLength(2);
  });
  it.each([
    ['a missing month', ['2020-01-31', '2020-03-31', '2020-04-01'], [1, 2, 3]],
    ['dates out of order', ['2020-02-03', '2020-01-31', '2020-03-02'], [1, 2, 3]],
    ['a close of nought', ['2020-01-31', '2020-02-28', '2020-03-02'], [1, 0, 3]],
    ['a close that is not a number', ['2020-01-31', '2020-02-28'], [Number.NaN, 2]],
    ['lists of different lengths', ['2020-01-31'], [1, 2]],
  ])('refuses %s', (_, dates, closes) => {
    expect(monthEnds(dates as string[], closes as number[])).toBeNull();
  });
});

describe('replayPlan', () => {
  it('counts one stretch for every month that can hold a whole one', () => {
    const range = replayPlan(index(uneven(240)), plan({ months: 60 }));
    expect(range).toMatchObject({ status: 'ready', stretches: 181, separate: 4, firstStart: '1990-01', lastStart: '2005-01' });
  });
  it('adds each month at its end, after the move', () => {
    const range = replayPlan(index(steady(240, 1.01)), plan({ monthlyAddition: 100 }));
    if (range.status !== 'ready') throw new Error(range.status);
    const expected = 1000 * 1.01 ** 12 + (100 * (1.01 ** 12 - 1)) / 0.01;
    expect(range.points).toHaveLength(13);
    expect(range.points[1]!.middle).toBeCloseTo(1110, 2);
    expect(range.points[12]!.low).toBeCloseTo(expected, 2);
    expect(range.points[12]!.high).toBeCloseTo(expected, 2);
  });
  it('orders the stretches at each month, checked against a slow count', () => {
    const moves = uneven(200);
    const range = replayPlan(index(moves), plan({ months: 24, target: 1100 }));
    if (range.status !== 'ready') throw new Error(range.status);
    const ends = Array.from({ length: 177 }, (_, s) => moves.slice(s, s + 24).reduce((held, move) => held * move, 1000));
    const last = range.points[24]!;
    expect(range.reached).toBe(ends.filter((end) => end >= 1100).length);
    expect(ends.filter((end) => end < last.low).length / 177).toBeCloseTo(0.1, 1);
    expect(ends.filter((end) => end > last.high).length / 177).toBeCloseTo(0.1, 1);
    expect(last.low).toBeLessThan(last.middle);
    expect(last.middle).toBeLessThan(last.high);
  });
  it('counts a stretch that lands exactly on the target', () => {
    expect(replayPlan(index(steady(240, 1)), plan({ monthlyAddition: 0.1, target: 1001.2 }))).toMatchObject({ reached: 229 });
  });
  it('draws nothing from too few stretches', () => {
    expect(replayPlan(index(uneven(240 + LEAST_STRETCHES - 2)), plan({ months: 240 })).status).toBe('too_few');
    expect(replayPlan(index(uneven(240 + LEAST_STRETCHES - 1)), plan({ months: 240 })).status).toBe('ready');
  });
  it('says when the plan is longer than the history', () => {
    expect(replayPlan(index(uneven(100)), plan({ months: 120 }))).toEqual({ status: 'too_short', historyMonths: 100 });
  });
  it.each([
    ['part of a month', { months: 12.5 }],
    ['under a year', { months: 11 }],
    ['over twenty years', { months: 241 }],
    ['nothing to replay', { startAmount: 0 }],
    ['money below nought', { monthlyAddition: -1 }],
    ['a target of nought', { target: 0 }],
  ])('refuses %s', (_, over) => {
    expect(replayPlan(index(uneven(400)), plan(over)).status).toBe('unreadable');
  });
  it('refuses a history with a month missing', () => {
    const history = index(uneven(300));
    history.months.splice(50, 1);
    expect(replayPlan(history, plan()).status).toBe('unreadable');
  });
});

describe('rangeLines', () => {
  const lines = (history: IndexHistory, wanted: RangePlan, currency = 'USD') => rangeLines(history, wanted, currency, replayPlan(history, wanted));

  it('says the count, the overlap, the index and what is left out', () => {
    expect(lines(index(steady(240, 1.01)), plan({ months: 90, target: 2000 }), 'AUD')).toEqual([
      '151 of 151 past stretches ended at A$2,000 or more.',
      '151 past stretches of 7 years 6 months, one starting each month from Jan 1990 to Jul 2002.',
      'They overlap: only 2 fit end to end without sharing a month.',
      'The index is the Sample 500, with dividends put back in, before tax, in US dollars.',
      'Your plan is in another currency, and moves in the exchange rate are left out.',
      'Fees and your own tax are left out.',
      'This is what happened before, not what will happen.',
    ]);
  });
  it('says so when only one stretch fits, and draws no figure from it', () => {
    expect(lines(index(uneven(300)), plan({ months: 240, target: 5 }))).toEqual([
      'There are too few past stretches to draw a range.',
      '61 past stretches of 20 years, one starting each month from Jan 1990 to Jan 1995.',
      'They overlap so much that only 1 fits without sharing a month.',
    ]);
  });
  it('leaves the target line out when there is no target', () => {
    expect(lines(index(uneven(240)), plan()).join(' ')).not.toContain('or more');
  });
  it('never gives odds', () => {
    const said = [lines(index(uneven(240)), plan({ target: 900 })), lines(index(uneven(60)), plan({ months: 120 })), lines(index([]), plan())].flat().join(' ');
    expect(said).not.toMatch(/chance|probab|likely|odds|expect|forecast|%/i);
  });
});
