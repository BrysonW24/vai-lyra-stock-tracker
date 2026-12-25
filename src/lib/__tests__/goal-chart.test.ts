import { describe, expect, it } from 'vitest';
import { pathLines, standingOn, type GoalPlan } from '../goal';
import { halfTick, pathScale, roundly, shortAmount } from '../goal-chart';

describe("the goal picture's scale", () => {
  it('matches the drawing', () => {
    expect(pathScale(250_000).marks).toEqual([250_000, 150_000, 50_000]);
    expect(pathScale(218_000).marks).toEqual([250_000, 150_000, 50_000]);
    expect(pathScale(1_000_000).marks).toEqual([1_000_000, 500_000, 0]);
    expect(halfTick('2026-06-24', 96)).toEqual({ at: 0.5, text: 'Jun 2030' });
  });
  it('shortens amounts', () => {
    expect([0, 950, 12_500, 100_000, 2_500_000, 1e9].map((value) => shortAmount(value, 'A$'))).toEqual(['0', 'A$950', 'A$12.5k', 'A$100k', 'A$2.5M', 'A$1B']);
    expect([473_238, 218_460.4, 87.6].map(roundly)).toEqual([473_000, 218_000, 88]);
  });
});

describe('pathLines', () => {
  const plan: GoalPlan = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-24', monthlyAddition: 500, currency: 'AUD' };
  it('leaves out the figure the card already shows, and only then', () => {
    expect(pathLines(standingOn(plan, '2026-12-25', 80_000))).toEqual([expect.stringMatching(/^The path says .* behind\.$/)]);
    expect(pathLines(standingOn(plan, '2026-12-25', 300_000))).toEqual([expect.stringMatching(/^You have A\$300,000, at or past/)]);
  });
});
