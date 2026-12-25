import { describe, expect, it } from 'vitest';
import type { GoalPlan } from '@/lib/goal';
import { feeWords, madeUpHref, readFee } from '@/lib/goal-fee';
import { madeUpFor, withinRange } from '@/lib/goal-made-up';
import type { PriceHistory } from '@/lib/goal-range';
import { goalRoad } from '@/lib/goal-road';

const history = { firstMonth: '1926-07', moves: Array.from({ length: 1204 }, (_, i) => 1.008 + 0.05 * Math.sin(i * 1.7)) };
const prices: PriceHistory = { firstMonth: '1926-06', levels: Array.from({ length: 1205 }, (_, i) => 17 * 1.0025 ** i), readOn: '2026-12-24' };
const plan = (over: Partial<GoalPlan> = {}): GoalPlan => ({ kind: 'amount', targetValue: 160_000, targetDate: '2038-12-01', startAmount: 30_000, startDate: '2026-12-01', monthlyAddition: 400, currency: 'AUD', ...over });
const range = (over: Partial<GoalPlan> = {}, { amountNow = 30_000, yearlyFeePct = 0, levels = prices as PriceHistory | null } = {}) =>
  madeUpFor({ plan: plan(over), amountNow, today: '2026-12-26', yearlyFeePct }, history, levels);

describe('a yearly fee', () => {
  it.each([['', 0], ['  ', 0], ['0', 0], ['1', 1], ['0.07', 0.07], ['.5', 0.5], ['1.25 %', 1.25], ['10', 10]])('reads "%s" as %d', (text, fee) => {
    expect(readFee(text)).toBe(fee);
  });
  it.each([['-1'], ['10.01'], ['abc'], ['1e1'], ['0.075'], ['1,5'], ['Infinity']])('does not take "%s"', (text) => {
    expect(readFee(text)).toBeNull();
  });
  it('is the only figure the address carries, and is said in full', () => {
    expect(madeUpHref()).toBe('/goal?view=made-up');
    expect(madeUpHref(0.07)).toBe('/goal?view=made-up&fee=0.07');
    expect([feeWords(1), feeWords(0.07)]).toEqual(['1%', '0.07%']);
  });
});

describe('the Made-up view', () => {
  it.each([[null, false], ['2026-12-01', false], ['2027-06-01', false], ['2027-12-26', true], ['2056-12-26', true], ['2060-06-01', false]])('with a goal for %s can be switched to: %s', (day, can) => {
    expect(withinRange(day, '2026-12-26')).toBe(can);
  });
  it.each([
    [{ targetDate: null }, 'Add a date', 'Add a date to see a range.'],
    [{ targetDate: '2026-12-01' }, 'Choose a later date', 'The date you set, 1 Dec 2026, has passed.'],
    [{ targetDate: '2027-06-01' }, 'Change your goal', 'Your goal is under a year away.'],
    [{ targetDate: '2060-06-01' }, 'Change your goal', 'Your goal is over 30 years away.'],
  ])('with %j says why there is no range', (over, button, line) => {
    const answer = range(over);
    expect(answer).toMatchObject({ status: 'nothing', button });
    expect(answer.status === 'nothing' && answer.lines[0]).toBe(line);
  });
  it('says so when there is nothing to grow, and when the history is too short', () => {
    expect(range({ monthlyAddition: 0 }, { amountNow: 0 })).toMatchObject({ status: 'nothing', button: 'Add a monthly amount' });
    const short = { ...history, moves: history.moves.slice(0, 200) };
    expect(madeUpFor({ plan: plan(), amountNow: 30_000, today: '2026-12-26', yearlyFeePct: 0 }, short, null)).toMatchObject({ status: 'nothing', lines: ['Not enough history for this long.', expect.any(String)] });
  });
  it("is in today's money when prices cover the history, and in plain dollars when they do not", () => {
    expect(range()).toMatchObject({ status: 'ready', todaysMoney: true, goalAmount: 160_000, monthlyAmount: 400, currency: 'AUD' });
    expect(range({}, { levels: null })).toMatchObject({ status: 'ready', todaysMoney: false });
    expect(range({}, { levels: { ...prices, firstMonth: '1990-01' } })).toMatchObject({ status: 'ready', todaysMoney: false });
  });
  it.each([['2031-12-26', false], ['2036-11-26', false], ['2036-12-26', true], ['2038-12-26', true]])("counts a goal for %s in the same money as the past does: today's money %s", (targetDate, todaysMoney) => {
    const road = goalRoad({ plan: plan({ targetDate }), amountNow: 30_000, today: '2026-12-26' }, history, prices);
    expect(road).toMatchObject({ status: 'ready', todaysMoney });
    expect(range({ targetDate })).toMatchObject({ status: 'ready', todaysMoney });
  });
  it('ends its range exactly where the bad run and the good run end', () => {
    const answer = range();
    if (answer.status !== 'ready') throw new Error('no range');
    const { low, high } = answer.points.at(-1)!;
    expect([low, high]).toEqual([answer.badRun.points.at(-1)!.worth, answer.goodRun.points.at(-1)!.worth]);
  });
  it('ends lower with a fee taken off', () => {
    const [none, one] = [range(), range({}, { yearlyFeePct: 1 })];
    if (none.status !== 'ready' || one.status !== 'ready') throw new Error('no range');
    expect(one.points.at(-1)!.middle).toBeLessThan(none.points.at(-1)!.middle);
    expect(one.reached).toBeLessThanOrEqual(none.reached);
  });
});
