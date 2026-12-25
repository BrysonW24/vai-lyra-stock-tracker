import { describe, it, expect } from 'vitest';
import { computeGoalProgress, nextMilestone, GOAL_MILESTONES } from '@/lib/goal';

describe('nextMilestone', () => {
  it('climbs from the previous rung to the next above the value', () => {
    expect(nextMilestone(6200)).toEqual({ from: 5000, to: 10000 });
    expect(nextMilestone(500)).toEqual({ from: 0, to: 1000 });
  });
  it('doubles past the top rung so the bar keeps meaning', () => {
    const top = GOAL_MILESTONES[GOAL_MILESTONES.length - 1];
    expect(nextMilestone(top + 1)).toEqual({ from: top, to: top * 2 });
  });
});

describe('computeGoalProgress', () => {
  it('measures progress from zero to the next milestone so the bar matches "X of Y"', () => {
    // $6,200 toward the $10k milestone -> 6200/10000 = 62%. fromAnchor still records the previous
    // rung ($5k) for context, but the bar runs from zero so it agrees with "$6.2k of $10k" on screen.
    const g = computeGoalProgress({ equity: 6200, investedBasis: 5000, cashAvailable: 1200 , currency: 'USD' });
    expect(g.target).toBe(10000);
    expect(g.fromAnchor).toBe(5000);
    expect(g.progressPct).toBe(62);
    expect(g.targetIsMilestone).toBe(true);
    expect(g.remaining).toBe(3800);
  });

  it('honours an explicit target above equity and runs progress from zero', () => {
    const g = computeGoalProgress({ equity: 25000, investedBasis: 20000, targetAmount: 100000 , currency: 'USD' });
    expect(g.target).toBe(100000);
    expect(g.targetIsMilestone).toBe(false);
    expect(g.progressPct).toBe(25);
  });

  it('says the gain against the money put in, in words (row 566)', () => {
    // Positions worth 2,647.14 on 1,200 put in: up 1,447.14, 120.6%.
    const up = computeGoalProgress({ equity: 2647.14, investedBasis: 1200 , currency: 'USD' });
    expect(up.totalReturnDollars).toBe(1447.14);
    expect(up.subline.startsWith('Up 120.6% on the US$1,200.00 you put in. ')).toBe(true);
    expect(up.subline).not.toContain('invested');
    const down = computeGoalProgress({ equity: 900, investedBasis: 1200 , currency: 'USD' });
    expect(down.subline.startsWith('Down 25.0% on the US$1,200.00 you put in. ')).toBe(true);
    const level = computeGoalProgress({ equity: 1200, investedBasis: 1200 , currency: 'USD' });
    expect(level.subline.startsWith('Level with the US$1,200.00 you put in. ')).toBe(true);
    expect(computeGoalProgress({ equity: 900, investedBasis: 1200, returnDoubted: true , currency: 'USD' }).subline).toContain('you put in (split unchecked). ');
  });

  it('computes return on invested capital, not on cash at rest', () => {
    // equity 11,000 = 10,000 positions + 1,000 cash; invested basis 8,000 -> +2,000 (+25%).
    const g = computeGoalProgress({ equity: 11000, investedBasis: 8000, cashAvailable: 1000 , currency: 'USD' });
    expect(g.totalReturnDollars).toBe(2000);
    expect(g.totalReturnPct).toBe(25);
  });

  it('reports pace from contributions alone and flags a far-off target as behind', () => {
    const g = computeGoalProgress({ equity: 6000, investedBasis: 5000, monthlyContribution: 50 , currency: 'USD' });
    // remaining ~4000 at $50/mo -> 80 months -> behind.
    expect(g.monthsToTargetAtContribution).toBe(80);
    expect(g.pace).toBe('behind');
  });

  it('is unknown pace when no contribution is set', () => {
    const g = computeGoalProgress({ equity: 6000, investedBasis: 5000 , currency: 'USD' });
    expect(g.monthsToTargetAtContribution).toBeNull();
    expect(g.pace).toBe('unknown');
  });
});

describe('the goal sentence agrees with the figures beside it', () => {
  it('writes the same full amounts as the tiles, not $k roundings', () => {
    const g = computeGoalProgress({ equity: 1000, investedBasis: 0, cashAvailable: 1000 , currency: 'USD' });
    expect(g.remaining).toBe(1500);
    expect(g.subline).toContain('US$1,500.00 to go');
    expect(g.subline).not.toContain('$2k');
    expect(g.subline).not.toContain('US$2k');
    expect(g.headline).toContain('US$1,000.00 of US$2,500.00');
  });

  it('in a card that writes whole dollars, the sentences write whole dollars too', () => {
    const g = computeGoalProgress({ equity: 9000, investedBasis: 9600, currency: 'USD', wholeMoney: true });
    expect(g.returnLine).toContain('the US$9,600 you put in');
    expect(g.subline).not.toContain('.00');
    expect(g.headline).toContain('US$9,000 of US$10,000');
    expect(computeGoalProgress({ equity: 1000, investedBasis: 0, cashAvailable: 1000, currency: 'AUD', wholeMoney: true }).paceLine).toContain('A$1,500 to go');
    // Cents are rounded, never cut: $9,600.50 is $9,601.
    expect(computeGoalProgress({ equity: 9000, investedBasis: 9600.5, currency: 'USD', wholeMoney: true }).returnLine).toContain('the US$9,601 you put in');
  });

  it('writes them in the base currency', () => {
    const g = computeGoalProgress({ equity: 1000, investedBasis: 0, cashAvailable: 1000, currency: 'AUD' });
    expect(g.subline).toContain('A$1,500.00 to go');
  });

  it('shows no return, not a zero one, when nothing is held', () => {
    const g = computeGoalProgress({ equity: 1000, investedBasis: 0, cashAvailable: 1000 , currency: 'USD' });
    expect(g.returnKnown).toBe(false);
    expect(g.noReturn).toBe('No positions yet');
  });
});
