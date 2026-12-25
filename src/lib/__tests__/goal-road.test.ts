import { describe, expect, it } from 'vitest';
import { pathLines, standingOn, type GoalPlan } from '../goal';
import { yearTick, pathScale, roadScale, shortAmount } from '../goal-chart';
import { reachedWith, replayPlan, spreadPlan, type MarketHistory, type PriceHistory } from '../goal-range';
import { amountsToTry, goalRoad, lengthWords } from '../goal-road';

/** Made-up moves from Jan 1930: 97 years less a month. */
const history: MarketHistory = { firstMonth: '1930-01', moves: Array.from({ length: 1163 }, (_, i) => 1.006 + 0.04 * Math.sin(i * 1.7) + 0.02 * Math.sin(i / 37)) };
const prices: PriceHistory = { firstMonth: '1929-12', levels: Array.from({ length: 1164 }, (_, i) => 17 * 1.0025 ** i), readOn: '2026-12-24' };
const plan = (over: Partial<GoalPlan> = {}): GoalPlan => ({ kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-24', monthlyAddition: 500, currency: 'AUD', ...over });
const road = (over: Partial<GoalPlan> = {}, more: { amountNow?: number; firstYears?: boolean } = {}, held: PriceHistory | null = prices) =>
  goalRoad({ plan: plan(over), amountNow: 91_400, today: '2026-12-25', ...more }, history, held);

describe('spreadPlan', () => {
  const run = { startAmount: 91_400, monthlyAmount: 500, years: 7.5 };
  /** The slow way: one stretch at a time. */
  const ends = Array.from({ length: 1163 - 90 + 1 }, (_, s) => history.moves.slice(s, s + 90).reduce((held, move) => held * move + 500, 91_400)).sort((a, b) => a - b);

  it('counts every stretch, and the ones that ended at the goal or above', () => {
    const spread = spreadPlan(history, run, 250_000);
    expect(spread).toMatchObject({ status: 'ready', stretches: 1074, reached: ends.filter((end) => end >= 250_000).length, separate: 12 });
    expect(reachedWith(history, run, 250_000)).toEqual({ stretches: 1074, reached: ends.filter((end) => end >= 250_000).length });
  });
  it('puts 1 in 10 below the low line and 1 in 10 above the high one', () => {
    const spread = spreadPlan(history, run, 250_000);
    if (spread.status !== 'ready') throw new Error(spread.status);
    const last = spread.points[90]!;
    expect(ends.filter((end) => end < last.low).length / ends.length).toBeCloseTo(0.1, 2);
    expect(ends.filter((end) => end > last.high).length / ends.length).toBeCloseTo(0.1, 2);
    const whole = replayPlan(history, run);
    if (whole.status !== 'ready') throw new Error(whole.status);
    expect(last.middle).toBe(whole.points[90]!.middle);
    expect(spread.points[0]).toEqual({ month: 0, low: 91_400, middle: 91_400, high: 91_400 });
  });
});

describe('goalRoad', () => {
  it('starts from what they have now and runs to the date, with more added each month counted beside it', () => {
    const drawn = road();
    if (drawn.status !== 'ready') throw new Error(drawn.status);
    expect(drawn).toMatchObject({ months: 90, stretches: 1074, goalAmount: 250_000, startDay: '2026-12-25', endDay: '2034-06-30', firstYears: false, todaysMoney: false, firstMonth: '1930-01', lastMonth: '2026-11' });
    expect(drawn.points[0]).toEqual({ at: 0, low: 91_400, middle: 91_400, high: 91_400 });
    expect(drawn.points.at(-1)!.at).toBe(1);
    expect(drawn.points.length).toBeLessThanOrEqual(61);
    expect(drawn.adding.map((row) => row.monthlyAmount)).toEqual([500, 800, 1200]);
    expect(drawn.adding[0]!.reached).toBe(drawn.reached);
    expect(drawn.adding[1]!.reached).toBeGreaterThanOrEqual(drawn.reached);
  });
  it('never hands out the months of the history', () => {
    const sent = JSON.stringify(road());
    expect(sent).not.toContain('moves');
    expect(sent).not.toContain(String(history.moves[500]));
  });
  it("is in today's money from ten years out, with plain dollars beside it, and the other way round before that", () => {
    const long = road({ targetDate: '2041-12-31' });
    const short = road();
    if (long.status !== 'ready' || short.status !== 'ready') throw new Error('no road');
    expect(long.todaysMoney).toBe(true);
    expect(long.otherWay!.reached).toBeGreaterThanOrEqual(long.reached);
    expect(short.otherWay!.reached).toBeLessThanOrEqual(short.reached);
    expect(long.pricesReadOn).toBe('2026-12-24');
    expect(road({ targetDate: '2041-12-31' }, {}, null)).toMatchObject({ status: 'ready', todaysMoney: false, otherWay: null, pricesReadOn: null });
  });
  it('says how little there is past 30 years, and draws the first ten when asked', () => {
    expect(road({ targetDate: '2066-12-31' })).toMatchObject({ status: 'too_few', months: 480, stretches: 684, separate: 2, firstStretches: 1044 });
    const first = road({ targetDate: '2066-12-31' }, { firstYears: true });
    expect(first).toMatchObject({ status: 'ready', firstYears: true, months: 120, endDay: '2036-12-25' });
    expect(first.status === 'ready' && first.adding).toHaveLength(1);
    expect(first.status === 'ready' && first.otherWay).toBeNull();
  });
  it.each([
    ['no date', { targetDate: null }, 'Add a date to see the road to it.'],
    ['a date gone by', { targetDate: '2026-11-30' }, 'The date you set, 30 Nov 2026, has passed.'],
    ['under a year', { targetDate: '2027-06-30' }, 'Your goal is less than a year away.'],
  ])('has nothing to draw with %s, and says so', (_, over, line) => {
    const none = road(over);
    expect(none.status === 'nothing' && none.lines[0]).toBe(line);
  });
  it('has nothing to draw with no money at all', () => {
    expect(road({ startAmount: 5, monthlyAddition: 0 }, { amountNow: 0 }).status).toBe('nothing');
  });
  it('reads a yearly rate as the figure it comes to', () => {
    const rate = road({ kind: 'yearly_rate', targetValue: 8 });
    expect(rate.status === 'ready' && Math.round(rate.goalAmount / 1000)).toBe(218);
  });
  it('offers amounts to try even when nothing is added yet', () => {
    expect(amountsToTry(0, 158_600, 90)).toEqual([0, 440, 880]);
    expect(amountsToTry(0, -10, 90)).toEqual([0]);
    expect(amountsToTry(0.5, 100, 90)).toEqual([0.5, 1.5, 2.5]);
  });
  it('says a length in years and months', () => {
    expect([90, 120, 13, 7].map(lengthWords)).toEqual(['7 years 6 months', '10 years', '1 year 1 month', '7 months']);
  });
});

describe('pathLines', () => {
  it('leaves out the figure the card already shows, and only then', () => {
    expect(pathLines(standingOn(plan(), '2026-12-25', 80_000))).toEqual([expect.stringMatching(/^The path says .* behind\.$/)]);
    expect(pathLines(standingOn(plan(), '2026-12-25', 300_000))).toEqual([expect.stringMatching(/^You have A\$300,000, at or past/)]);
  });
});

describe('the scales', () => {
  it('match the drawings', () => {
    expect(roadScale(407_000, 250_000)).toEqual({ top: 500_000, marks: [0, 100_000, 200_000, 300_000, 400_000, 500_000] });
    expect(pathScale(250_000).marks).toEqual([250_000, 150_000, 50_000]);
    expect(pathScale(218_000).marks).toEqual([250_000, 150_000, 50_000]);
    expect(pathScale(1_000_000).marks).toEqual([1_000_000, 500_000, 0]);
    expect(yearTick('2026-12-25', 90)).toEqual({ at: 37 / 90, text: '2030' });
  });
  it('always leave room over the goal, and name a month on a short road', () => {
    for (const goal of [90, 87_350, 500_000, 1e9]) expect(roadScale(goal * 0.8, goal).top).toBeGreaterThan(goal * 1.1);
    expect(yearTick('2026-02-25', 13).text).toMatch(/^[A-Z][a-z]{2} 2026$/);
  });
  it('shorten amounts', () => {
    expect([0, 950, 12_500, 100_000, 2_500_000, 1e9].map((value) => shortAmount(value, 'A$'))).toEqual(['0', 'A$950', 'A$12.5k', 'A$100k', 'A$2.5M', 'A$1B']);
  });
});
