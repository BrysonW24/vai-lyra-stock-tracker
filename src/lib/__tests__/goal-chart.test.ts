import { describe, expect, it } from 'vitest';
import { pathLines, standingOn, type GoalPlan } from '../goal';
import { goalCardPlan } from '../goal-now';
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
  it('says nothing about a goal with no date: those lines count from the day it was set, not from what they have now', () => {
    const standing = standingOn({ ...plan, targetDate: null }, '2026-12-25', 91_400);
    expect(standing.lines.join(' ')).toContain('A$168,000');
    expect(pathLines(standing)).toEqual([]);
  });
});

describe("Home's goal card", () => {
  const goal = { kind: 'amount' as const, targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-24', monthlyAddition: 500, additionDay: 24, currency: 'AUD' };
  const at = { saved: { state: 'saved' as const, goal }, live: true, baseCurrency: 'AUD', bookCurrency: 'AUD', equity: 80_000, note: null, uncounted: false, today: '2026-12-25' };
  const standing = (over: object) => {
    const plan = goalCardPlan({ ...at, ...over });
    return plan?.state === 'saved' ? plan.standing.length : plan;
  };
  it('says where they stand only when it knows what they have now', () => {
    expect(standing({})).toBe(1);
    // The settings were not read, so their cash is unknown and the holdings alone would look far behind.
    expect(standing({ baseCurrency: null, equity: 5_000 })).toBe(0);
    expect(standing({ bookCurrency: 'USD' })).toBe(0);
    expect(standing({ equity: null })).toBe(0);
  });
  it('has a path to draw only then too', () => {
    const path = (over: object) => {
      const plan = goalCardPlan({ ...at, ...over });
      return plan?.state === 'saved' ? plan.path : plan;
    };
    expect(path({})).toMatchObject({ status: 'behind', since: -2_000 });
    for (const unknown of [{ baseCurrency: null }, { bookCurrency: 'USD' }, { equity: null }, { uncounted: true }, { equity: 250_000 }]) expect(path(unknown)).toBeNull();
  });
  it('is left out for a sample, for Solo and for a goal it could not read', () => {
    expect(standing({ live: false })).toBeUndefined();
    expect(standing({ live: false, saved: { state: 'none' } })).toBeUndefined();
    expect(standing({ saved: { state: 'unread' } })).toBeUndefined();
    expect(standing({ saved: { state: 'none' } })).toEqual({ state: 'none' });
  });
});
