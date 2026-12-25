/** Figures checked by hand (audit v3 B39, B40). */
import { describe, expect, it } from 'vitest';
import { calculateCompoundInterest, calculateProfitTarget } from '@/lib/calculators';

// Closed form, worked by hand: balance = P*g + c*(g-1)/r, g = (1+r)^n, r = rate per period,
// c = money added per period, n = periods. $10,000 start, $500 a month, 7% a year, 10 years.
const closedForm = (periodsPerYear: number) => {
  const r = 0.07 / periodsPerYear;
  const n = 10 * periodsPerYear;
  const c = 500 * (12 / periodsPerYear);
  const g = (1 + r) ** n;
  return 10_000 * g + (c * (g - 1)) / r;
};

describe('compound interest contributions', () => {
  it.each([12, 4, 1])('adds the same 70,000 of contributions at %i periods a year', (periods) => {
    const result = calculateCompoundInterest(10_000, 500, 7, 10, periods);
    // 10,000 + 500 * 120 months
    expect(result.totalContributed).toBe(70_000);
    expect(result.finalBalance).toBeCloseTo(closedForm(periods), 1);
    expect(result.totalInterest).toBeCloseTo(result.finalBalance - 70_000, 1);
  });

  it('monthly is unchanged at 106,639.02 and annual is about 102,570 (hand: 19,671.51 + 82,898.69)', () => {
    expect(calculateCompoundInterest(10_000, 500, 7, 10, 12).finalBalance).toBeCloseTo(106_639.02, 1);
    expect(calculateCompoundInterest(10_000, 500, 7, 10, 1).finalBalance).toBeCloseTo(102_570.2, 0);
  });

  it.each([12, 4, 1])('gives the chart a point per period ending at month 120 (%i a year)', (periods) => {
    const { periodBalances } = calculateCompoundInterest(10_000, 500, 7, 10, periods);
    expect(periodBalances).toHaveLength(10 * periods);
    expect(periodBalances[periodBalances.length - 1].period).toBe(120);
  });
});

describe('profit target with no stop', () => {
  it('gives no ratio and no break-even win rate for a 0% stop, not Infinity or 0%', () => {
    const r = calculateProfitTarget(100, 10, 0, 100);
    expect(r.riskRewardRatio).toBeNull();
    expect(r.winRateRequired).toBeNull();
    expect(r.targetPrice).toBe(110);
  });

  it('keeps the normal case: 10% target, 5% stop is 1:1.62 after costs and needs 38.1%', () => {
    const r = calculateProfitTarget(100, 10, 5, 100);
    // $72 to buy and sell $10,000 ($20 brokerage, $52 slip): $1,000 - $72 = $928, and $500 + $72 = $572.
    expect(r.profitAtTarget).toBe(928);
    expect(r.riskRewardRatio).toBe(1.62);
    expect(r.winRateRequired).toBeCloseTo(38.13, 2);
  });
});
