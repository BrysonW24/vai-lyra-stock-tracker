import { describe, expect, it } from 'vitest';
import { MARKETS } from '../goal-range';
import { goalOutcomes, THIN_LINES, type MarketAssumption, type OutcomePlan } from '../goal-outcomes';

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

describe('what the past averaged, by hand', () => {
  it('gives growth, swing and the rise in prices a year', () => {
    // 35 months hold 24 stretches of 12, and 12 of them take in the one month that rose by 21 in 100. Half at 1.21 and
    // half at 1 are each 1.1 times from the middle. Growth is 1.21 to the power of 12 / 35, or 1.0675: the years at 1 are
    // within 1.1 times of it, and the years at 1.21 are 1.13 times above.
    const moves = [...steady(11, 1), 1.21, ...steady(23, 1)];
    expect(ready(plan(), past(moves)).past).toEqual({ yearlyGrowthPct: 6.8, yearlySwingPct: 10, withinSwingPct: 50, yearlyPriceRisePct: null });
    const prices = { firstMonth: '1989-12', levels: Array.from({ length: 36 }, (_, i) => 20 * 1.01 ** i), readOn: '2026-12-25' };
    // 1.01 twelve times over is 1.1268.
    expect(ready(plan(), { kind: 'history', history: { firstMonth: '1990-01', moves }, prices }).past?.yearlyPriceRisePct).toBe(12.7);
  });
  it("gives none for the reader's own figures", () => {
    expect(ready(plan(), own(6, 15)).past).toBeNull();
  });
});

describe('a yearly fee, by hand', () => {
  it('comes off each year, and none is taken unless it is given', () => {
    // 1,000 x 1.1 x 0.99.
    const answer = ready(plan({ yearlyFeePct: 1 }), own(10, 0));
    expect(answer.points[12]!.middle).toBe(1089);
    expect(answer.yearlyFeePct).toBe(1);
    expect(ready(plan(), own(10, 0)).yearlyFeePct).toBe(0);
  });
  it.each([-1, 100, Number.NaN])('refuses %s', (yearlyFeePct) => {
    expect(goalOutcomes(plan({ yearlyFeePct }), own(5, 10))).toEqual({ status: 'unreadable' });
  });
});

describe('a bad run and a good run, by hand', () => {
  it('are the markets 1 in 10 from each end, each with its worst fall', () => {
    // About half the markets halve once and stay there. The rest never move.
    const { badRun, goodRun } = ready(plan(), past([...steady(10, 1), 0.5, ...steady(13, 1)]));
    expect(badRun).toEqual({ points: [{ month: 0, worth: 1000, putIn: 1000 }, { month: 12, worth: 500, putIn: 1000 }], worstFallPct: 50 });
    expect(goodRun).toEqual({ points: [{ month: 0, worth: 1000, putIn: 1000 }, { month: 12, worth: 1000, putIn: 1000 }], worstFallPct: 0 });
  });
  it('count the monthly amounts in, and in the fall', () => {
    // Halving each month with 100 added settles at 200: 200 + 800 / 2 to the power of 12 is 200.20, drawn as 200.
    const { badRun } = ready(plan({ monthlyAmount: 100 }), past(steady(24, 0.5)));
    expect(badRun).toEqual({ points: [{ month: 0, worth: 1000, putIn: 1000 }, { month: 12, worth: 200, putIn: 2200 }], worstFallPct: 80 });
  });
  it("count each amount at what it could buy when it went in, in today's money", () => {
    const prices = { firstMonth: '1989-12', levels: Array.from({ length: 25 }, (_, i) => 20 * 1.02 ** i), readOn: '2026-12-25' };
    const { badRun } = ready(plan({ amountNow: 0, monthlyAmount: 100 }), { kind: 'history', history: { firstMonth: '1990-01', moves: steady(24, 1) }, prices });
    expect(badRun.points[1]!.putIn).toBeCloseTo((100 * (1 - 1.02 ** -12)) / 0.02, 2);
  });
  it('see a fall that was won back inside the year', () => {
    // Down by half, then doubled: the year ends where it began. 1 start in 12 doubles first and then halves, also a fall of 50.
    const { badRun } = ready(plan(), past(Array.from({ length: 48 }, (_, i) => (i % 12 === 5 ? 0.5 : i % 12 === 6 ? 2 : 1))));
    expect(badRun.points.map(({ month, worth }) => [month, worth])).toEqual([[0, 1000], [12, 1000]]);
    expect(badRun.worstFallPct).toBe(50);
  });
  it('are dealt afresh for each length, so two answers never differ by one real month', () => {
    // Every month here stays level or doubles, so a market carried on for one more month ends the same or doubled.
    const doubling = past(Array.from({ length: 1204 }, (_, i) => (i % 24 < 6 ? 2 : 1)));
    const ends = (targetDate: string) => ready(plan({ targetDate }), doubling).thinLines.map((line) => line.at(-1)!);
    const [shorter, longer] = [ends('2028-01-26'), ends('2028-02-26')];
    expect(longer.some((end, line) => ![1, 2].includes(end / shorter[line]!))).toBe(true);
  });
  it('are given to three figures after today', () => {
    const { badRun, thinLines } = ready(plan({ amountNow: 1234.56, targetDate: '2030-12-26' }), past(uneven(1204)));
    expect(badRun.points[0]!.worth).toBe(1234.56);
    const later = [...badRun.points.slice(1).map(({ worth }) => worth), ...thinLines.flatMap((line) => line.slice(1))];
    expect(later.every((worth) => worth === Number(worth.toPrecision(3)))).toBe(true);
  });
  it('are never drawn at points less than a year apart, and neither are the thin lines', () => {
    // 125 months: 120 is left out, because the last month is only five after it.
    const answer = ready(plan({ targetDate: '2037-05-26' }), past(uneven(1204)));
    expect(answer.badRun.points.map(({ month }) => month)).toEqual([0, 12, 24, 36, 48, 60, 72, 84, 96, 108, 125]);
    expect(answer.goodRun.points).toHaveLength(11);
    expect(answer.thinLines).toHaveLength(THIN_LINES);
    expect(answer.thinLines.every((line) => line.length === 11 && line[0] === 1000)).toBe(true);
    const last = answer.points.at(-1)!;
    // The band's edge falls between two markets, and the run is one of them: the difference is a hair.
    expect(Math.abs(answer.badRun.points[10]!.worth / last.low - 1)).toBeLessThan(0.02);
    expect(Math.abs(answer.goodRun.points[10]!.worth / last.high - 1)).toBeLessThan(0.02);
  });
});

describe('the order the months are dealt in', () => {
  const twoYears = plan({ targetDate: '2028-12-26' });
  it('is another one when a month changes, however little, and when a new month arrives, which the answer dates', () => {
    const moves = uneven(1204);
    const [before, nudged, after] = [moves, moves.map((move, i) => (i === 600 ? move + 1e-12 : move)), [...moves, 1]].map((each) => ready(twoYears, past(each)));
    expect(nudged!.thinLines).not.toEqual(before!.thinLines);
    expect(after!.thinLines).not.toEqual(before!.thinLines);
    expect([before, after].map((answer) => answer!.restsOn)).toMatchObject([{ lastMonth: '2090-04' }, { lastMonth: '2090-05' }]);
  });
  it('is not told: the answer has these parts and no others', () => {
    const answer = ready(twoYears, past(uneven(1204)));
    expect(Object.keys(answer).sort()).toEqual(['badRun', 'goodRun', 'markets', 'months', 'past', 'points', 'reached', 'restsOn', 'status', 'thinLines', 'todaysMoney', 'yearlyFeePct']);
    expect(Object.keys(answer.badRun).sort()).toEqual(['points', 'worstFallPct']);
    expect(answer.badRun.points.map((point) => Object.keys(point).sort())).toEqual(Array(3).fill(['month', 'putIn', 'worth']));
  });
  it('cannot be learnt by running this file on another history of the same length', () => {
    // Setting two answers side by side needs to know which months each market was dealt. Someone without the history
    // would run the code on one of their own, where each start gives its own figure, and read the starts off that.
    const EACH = 0.002;
    const ramp = Array.from({ length: 1204 }, (_, i) => Math.exp(EACH * i));
    const yearFrom = (moves: number[], start: number) => Array.from({ length: 12 }, (_, i) => moves[(start + i) % moves.length]!).reduce((all, move) => all * move, 1);
    // A year from `start` on the ramp grows by EACH times 12 starts and 66, in logs.
    const starts = ready(twoYears, past(ramp)).thinLines.map((line) => Math.round((Math.log(line[1]! / line[0]!) / EACH - 66) / 12));
    const right = (moves: number[]) =>
      ready(twoYears, past(moves)).thinLines.filter((line, i) => Math.abs(line[1]! / line[0]! / yearFrom(moves, starts[i]!) - 1) < 0.006).length;
    // It does read the starts of their own history: all but a year that runs over the end. It says nothing of the real one.
    expect(right(ramp)).toBeGreaterThan(30);
    expect(right(uneven(1204))).toBeLessThan(12);
  });
});
