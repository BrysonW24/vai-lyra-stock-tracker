import { describe, expect, it } from 'vitest';
import { goalOutcomes, MARKETS, type MarketAssumption, type OutcomePlan } from '../goal-outcomes';

/** Made-up moves, the first in Jan 1990. */
const past = (moves: number[]): MarketAssumption => ({ kind: 'history', history: { firstMonth: '1990-01', moves } });
const steady = (n: number, move: number) => new Array<number>(n).fill(move);
const uneven = (n: number) => Array.from({ length: n }, (_, i) => 1.005 + 0.04 * Math.sin(i * 1.7) + 0.01 * Math.sin(i / 23));
const own = (yearlyGrowthPct: number, yearlySwingPct: number): MarketAssumption => ({ kind: 'own', yearlyGrowthPct, yearlySwingPct });
/** One year away unless told otherwise. */
const plan = (over: Partial<OutcomePlan> = {}): OutcomePlan => ({ amountNow: 1000, monthlyAmount: 0, goalAmount: 1000, today: '2026-12-26', targetDate: '2027-12-26', ...over });
function ready(wanted: OutcomePlan, assumption: MarketAssumption) {
  const answer = goalOutcomes(wanted, assumption);
  if (answer.status !== 'ready') throw new Error(answer.status);
  return answer;
}
/** Within 150 of the count worked out by hand: more than six times the 22 that luck moves it by. */
const near = (count: number, expected: number) => expect(Math.abs(count - expected)).toBeLessThan(150);

describe('goalOutcomes, by hand', () => {
  it("grows at the reader's own rate when they give no swing", () => {
    const { points, reached } = ready(plan({ goalAmount: 1100 }), own(10, 0));
    expect(points).toHaveLength(13);
    expect(points[0]).toEqual({ month: 0, low: 1000, middle: 1000, high: 1000 });
    // Half a year is the square root of 1.1.
    expect(points[6]).toEqual({ month: 6, low: 1048.81, middle: 1048.81, high: 1048.81 });
    expect(points[12]).toEqual({ month: 12, low: 1100, middle: 1100, high: 1100 });
    expect(reached).toBe(MARKETS);
  });
  it('adds each month at its end, after the move', () => {
    const { points } = ready(plan({ monthlyAmount: 100 }), past(steady(24, 1.01)));
    expect(points[1]!.middle).toBe(1110);
    expect(points[12]!.middle).toBeCloseTo(1000 * 1.01 ** 12 + (100 * (1.01 ** 12 - 1)) / 0.01, 2);
  });
  it('halves about half the markets when one month in two years halved', () => {
    // 12 of the 24 places a year can start from take in the bad month.
    const { points, reached } = ready(plan(), past([...steady(10, 1), 0.5, ...steady(13, 1)]));
    expect(points[12]).toMatchObject({ low: 500, high: 1000 });
    near(reached, MARKETS / 2);
  });
  it('keeps a fall that ran for two months together', () => {
    // 11 of 24 starts take in both bad months and end at 250. Dealt one month at a time, 74 in 100 would pass 300.
    const { reached } = ready(plan({ goalAmount: 300 }), past([...steady(10, 1), 0.5, 0.5, ...steady(12, 1)]));
    near(reached, (MARKETS * 13) / 24);
  });
  it("spreads the reader's own swing so about 2 years in 3 land inside it", () => {
    near(ready(plan(), own(0, 20)).reached, MARKETS / 2);
    // Above 1,200, and above 1,000 / 1.2: the bell curve puts 15.87 in 100 past one swing on each side.
    near(ready(plan({ goalAmount: 1200 }), own(0, 20)).reached, MARKETS * 0.1587);
    near(ready(plan({ goalAmount: 1000 / 1.2 }), own(0, 20)).reached, MARKETS * 0.8413);
  });
});

describe("goalOutcomes in today's money", () => {
  const withPrices = (moves: number[], levels: number[]): MarketAssumption => ({
    kind: 'history',
    history: { firstMonth: '1990-01', moves },
    prices: { firstMonth: '1989-12', levels, readOn: '2026-12-25' },
  });
  const rising = (n: number, by: number) => Array.from({ length: n }, (_, i) => 20 * by ** i);

  it('takes a steady rise in prices out', () => {
    const { points, todaysMoney } = ready(plan(), withPrices(steady(24, 1.01), rising(25, 1.01)));
    expect(points[12]).toEqual({ month: 12, low: 1000, middle: 1000, high: 1000 });
    expect(todaysMoney).toBe(true);
  });
  it('keeps the monthly amount the same in dollars, so a later one buys less', () => {
    const { points } = ready(plan({ amountNow: 0, monthlyAmount: 100 }), withPrices(steady(24, 1), rising(25, 1.02)));
    expect(points[12]!.middle).toBeCloseTo(1200 / 1.02 ** 12, 2);
  });
  it('deals only the months both histories hold, and says which', () => {
    const { restsOn } = ready(plan(), withPrices(steady(40, 1), rising(37, 1.01)));
    expect(restsOn).toEqual({ kind: 'history', years: 3, separate: 3, firstMonth: '1990-01', lastMonth: '1992-12', pricesReadOn: '2026-12-25' });
  });
  it('refuses prices with a hole', () => {
    expect(goalOutcomes(plan(), withPrices(steady(24, 1), [...rising(10, 1.01), Number.NaN, ...rising(14, 1.01)]))).toEqual({ status: 'unreadable' });
  });
});

describe('goalOutcomes', () => {
  const tenYears = plan({ goalAmount: 3000, targetDate: '2036-12-26' });

  it('gives the same goal the same picture every time', () => {
    expect(goalOutcomes(tenYears, past(uneven(1204)))).toEqual(goalOutcomes(tenYears, past(uneven(1204))));
    expect(goalOutcomes(tenYears, own(6, 15))).toEqual(goalOutcomes(tenYears, own(6, 15)));
  });
  it('never reaches the goal less often for adding more each month', () => {
    const counts = [0, 5, 10, 20, 40].map((monthlyAmount) => ready({ ...tenYears, monthlyAmount }, past(uneven(1204))).reached);
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
  });
  it('says what it rests on, and hands none of the months back', () => {
    const moves = uneven(1204);
    const answer = ready(tenYears, past(moves));
    expect(answer.restsOn).toEqual({ kind: 'history', years: 100, separate: 10, firstMonth: '1990-01', lastMonth: '2090-04', pricesReadOn: null });
    expect(answer.todaysMoney).toBe(false);
    expect(JSON.stringify(answer)).not.toContain(String(moves[500]));
    expect(ready(tenYears, own(6, 15)).restsOn).toEqual({ kind: 'own', yearlyGrowthPct: 6, yearlySwingPct: 15 });
  });
  it('draws a long goal with few points, and always its last month', () => {
    const { months, points } = ready(plan({ targetDate: '2056-12-26' }), past(uneven(1204)));
    expect(months).toBe(360);
    expect(points).toHaveLength(61);
    expect(points[60]!.month).toBe(360);
    // 125 months, drawn every third one: 0 to 123, then the last.
    const uneventful = ready(plan({ targetDate: '2037-05-26' }), own(5, 10));
    expect(uneventful.points.slice(-2).map(({ month }) => month)).toEqual([123, 125]);
    expect(uneventful.points.every(({ low, middle, high }) => low <= middle && middle <= high)).toBe(true);
  });
  it('draws nothing from one separate stretch, and draws from two', () => {
    expect(goalOutcomes(plan(), past(uneven(23)))).toEqual({ status: 'too_short', separate: 1, firstMonth: '1990-01', lastMonth: '1991-11' });
    expect(goalOutcomes(plan(), past(uneven(24)))).toMatchObject({ status: 'ready' });
  });
  it.each([
    ['a date that has passed', '2026-12-25', 'date_passed'],
    ['today', '2026-12-26', 'date_passed'],
    ['less than a year', '2027-10-26', 'outside_years'],
    ['more than thirty years', '2057-02-26', 'outside_years'],
    ['a day that is not one', '2030-02-31', 'unreadable'],
  ])('gives %s its own answer', (_, targetDate, status) => {
    expect(goalOutcomes(plan({ targetDate }), own(5, 10))).toEqual({ status });
  });
  it.each([
    ['nothing saved and nothing added', { amountNow: 0 }],
    ['money below nought', { monthlyAmount: -1 }],
    ['a goal of nothing', { goalAmount: 0 }],
    ['an amount that is not a number', { amountNow: Number.NaN }],
  ])('refuses %s', (_, over) => {
    expect(goalOutcomes(plan(over), own(5, 10))).toEqual({ status: 'unreadable' });
  });
  it.each([
    ['a history with no months', past([]), 'too_short'],
    ['a move of nought', past([...steady(40, 1), 0]), 'unreadable'],
    ['losing everything each year', own(-100, 10), 'unreadable'],
    ['a swing below nought', own(5, -1), 'unreadable'],
    ['a rate that is not a number', own(Number.NaN, 10), 'unreadable'],
  ])('refuses %s', (_, assumption, status) => {
    expect(goalOutcomes(plan(), assumption)).toMatchObject({ status });
  });
});
