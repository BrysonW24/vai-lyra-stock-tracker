/**
 * A loss at the stop counts the whole cost to buy and sell, and a size worked out from a risk limit keeps that
 * loss inside it. Lyra-walk, 25 Dec 2026: Plan a trade gave 5 NVDA and "$53.70" against its own $50 limit,
 * where the loss was $57.40.
 */
import { describe, expect, it } from 'vitest';
import { calculateProfitTarget, calculatePositionSizing } from '@/lib/calculators';
import { calculatePositionSizing as simulate, calculateRiskReward, calculateScenarioOutcomes } from '@/lib/simulation';
import { lossAtStop, sizeWithinRisk } from '../costs';
import { buildTradePlan, renderTradePlanText } from '../trade-plan';

const nvda = { symbol: 'NVDA', entryPrice: 140, stopPrice: 130, targetPrice: 160, accountSize: 5000, riskPercentPerTrade: 1, liquidity: 100 };

describe('the plan that went over its own limit', () => {
  it('counts both halves of the cost: 5 shares lose $57.40, not $53.70', () => {
    // 5 x $10 to the stop, $3 to buy, $3 to sell, and 0.1% slip each way on $700.
    expect(lossAtStop(5, nvda).loss).toBe(57.4);
  });

  it('sizes NVDA at 4 shares, a $47.12 loss inside the $50 limit', () => {
    const plan = buildTradePlan(nvda);
    expect(plan.riskDollars).toBe(50);
    expect(plan.shares).toBe(4);
    expect(plan.worstCaseLossDollars).toBe(47.12); // 40 + 6 + 1.12
    expect(plan.gainAtTargetDollars).toBe(72.88); // 80 - the same 7.12
    expect(renderTradePlanText(plan)).toContain('about 47.12, costs to buy and sell included (risk budget 50)');
  });

  it('fills the limit with part shares and never passes it', () => {
    const plan = buildTradePlan({ ...nvda, wholeSharesOnly: false });
    expect(plan.shares).toBe(4.28); // (50 - 6) / (10 + 0.28)
    expect(plan.worstCaseLossDollars).toBe(50);
  });

  it('counts the minimum fee on an ASX share held in Australian dollars, and no currency cost', () => {
    // 1% of A$5,000 is A$50, A$3 a share to the stop: 16 shares before costs, 13 with them.
    const plan = buildTradePlan({ symbol: 'BHP.AX', entryPrice: 45, stopPrice: 42, accountSize: 5000, riskPercentPerTrade: 1 });
    expect(plan.cost).toMatchObject({ commission: 6, fx: 0 });
    expect(plan.shares).toBe(13);
    expect(plan.worstCaseLossDollars).toBe(48.04); // 39 + 6 + 3.04
    expect(lossAtStop(14, { entryPrice: 45, stopPrice: 42 }).loss).toBeGreaterThan(50);
  });

  it('says so when the limit has no room for one share, though the cash does', () => {
    const plan = buildTradePlan({ ...nvda, accountSize: 1500 });
    expect(plan.shares).toBe(0);
    expect(plan.oneShareLossDollars).toBe(16.28); // over the $15 limit
    expect(plan.worstCaseLossDollars).toBeNull();
    expect(plan.flags).toContain('capital-too-small');
    expect(renderTradePlanText(plan)).toContain('no share fits.\n- One share would lose about 16.28 if the stop is hit, costs included, over the risk budget of 15');
    // When the price is the reason, it is not blamed on the risk limit.
    expect(buildTradePlan({ ...nvda, accountSize: 500 }).oneShareLossDollars).toBeNull();
  });
});

describe('at any price, account and cost', () => {
  it('stays inside the limit, and one more share would not', () => {
    for (const entryPrice of [0.05, 0.62, 7.3, 45, 182.4, 912.35]) {
      for (const stopPct of [0.5, 3, 8, 30]) {
        for (const limit of [5, 12.5, 50, 400, 6000]) {
          for (const crossCurrency of [false, true]) {
            for (const step of [1, 0.01]) {
              const trade = { entryPrice, stopPrice: entryPrice * (1 - stopPct / 100), crossCurrency };
              const { shares } = sizeWithinRisk(limit, trade, { step });
              const at = JSON.stringify({ ...trade, limit, step, shares });
              if (shares > 0) expect(lossAtStop(shares, trade).loss, at).toBeLessThanOrEqual(limit);
              // Three cents is the most the rounding of a cost's parts can hold a size back.
              const more = shares + step;
              expect(lossAtStop(more, trade).loss, at).toBeGreaterThan(limit - 0.06);
            }
          }
        }
      }
    }
  });

  it('has no size without a stop below the entry, or a limit', () => {
    expect(sizeWithinRisk(50, { entryPrice: 10, stopPrice: 10 }).shares).toBe(0);
    expect(sizeWithinRisk(0, { entryPrice: 10, stopPrice: 9 }).shares).toBe(0);
  });
});

describe('reward to risk', () => {
  it('is the two money figures the page shows, so $60.63 over $41.37 is 1.47, not 2', () => {
    // Buy 342, stop 325, target 376: 2 shares, $7.37 to buy and sell.
    const plan = buildTradePlan({ symbol: 'X', entryPrice: 342, stopPrice: 325, targetPrice: 376, accountSize: 5000, riskPercentPerTrade: 1, liquidity: 100 });
    expect([plan.worstCaseLossDollars, plan.gainAtTargetDollars]).toEqual([41.37, 60.63]);
    expect(plan.rMultipleToTarget).toBe(1.47);
    expect(plan.breakEvenWinRatePct).toBe(40.56);
    expect(renderTradePlanText(plan)).toContain('- Reward-to-risk to target: 1.47 to 1 after costs (needs a 40.56% win rate to break even).');
  });

  it('is the same in the plan, the simulation and the profit calculator', () => {
    const plan = buildTradePlan({ symbol: 'X', entryPrice: 100, stopPrice: 95, targetPrice: 110, accountSize: 5000, riskPercentPerTrade: 1 });
    const inputs = { availableCash: 5000, ticker: 'X', tradeAmount: plan.shares * 100, entryPrice: 100, stopPercent: 5, targetPercent: 10, holdingPeriodDays: 21 };
    expect(calculateRiskReward(inputs, simulate(inputs)).riskRewardRatio).toBeCloseTo(plan.rMultipleToTarget!, 2);
    const profit = calculateProfitTarget(100, 10, 5, plan.shares);
    expect(profit.riskRewardRatio).toBe(plan.rMultipleToTarget);
    expect(profit.winRateRequired).toBe(plan.breakEvenWinRatePct);
    expect(profit.profitAtTarget).toBe(plan.gainAtTargetDollars);
  });

  it('is not given when costs use up the target, and the copied plan says why', () => {
    const plan = buildTradePlan({ symbol: 'X', entryPrice: 10, stopPrice: 9, targetPrice: 10.05, accountSize: 5000, riskPercentPerTrade: 1 });
    expect(plan.gainAtTargetDollars).toBeLessThan(0);
    expect(plan.rMultipleToTarget).toBeNull();
    expect(plan.breakEvenWinRatePct).toBeNull();
    expect(renderTradePlanText(plan)).toContain('none, because the cost to buy and sell uses up all this target makes.');
    expect(calculateProfitTarget(10, 0.5, 10, 41).riskRewardRatio).toBeNull();
  });
});

describe('the other places that size or state a loss', () => {
  const terms = { entryPrice: 140, stopPrice: 130 };

  it('the position calculator gives the plan’s size for the same numbers', () => {
    const plan = buildTradePlan({ symbol: 'X', ...terms, accountSize: 5000, riskPercentPerTrade: 1 });
    expect(calculatePositionSizing(5000, 1, 140, 130).wholeShares).toBe(plan.shares);
    expect(lossAtStop(calculatePositionSizing(5000, 1, 140, 130).positionSizeShares, terms).loss).toBeLessThanOrEqual(50);
  });

  it('the simulation gives no reward to risk without both a stop and a target, or when costs use up the target', () => {
    const ratio = (stopPercent: number, targetPercent: number) => {
      const inputs = { availableCash: 5000, ticker: 'X', tradeAmount: 2000, entryPrice: 50, stopPercent, targetPercent, holdingPeriodDays: 21 };
      return calculateRiskReward(inputs, simulate(inputs)).riskRewardRatio;
    };
    // With no stop the only "risk" is the $16.40 of costs: $263.60 over it read as 16 to 1.
    expect(ratio(0, 14)).toBeNull();
    expect(ratio(6, 0)).toBeNull();
    // A 0.5% target makes $10, less than the costs.
    expect(ratio(6, 0.5)).toBeNull();
    expect(ratio(6, 14)).toBeCloseTo(263.6 / 136.4, 6);
  });

  it('the simulation loses at the stop what the plan says, and its bear case at the stop agrees', () => {
    const inputs = { availableCash: 5000, ticker: 'X', tradeAmount: 1400, entryPrice: 140, stopPercent: 5, targetPercent: 10, holdingPeriodDays: 21 };
    const sizing = simulate(inputs);
    const { loss, cost } = lossAtStop(10, { entryPrice: 140, stopPrice: 133 });
    expect(sizing.riskDollar).toBe(loss);
    expect(calculateRiskReward(inputs, sizing).rewardDollar).toBeCloseTo(140 - cost.roundTripCost, 6);
    const [bull, base, bear] = calculateScenarioOutcomes(inputs, sizing, 10, -5);
    expect(bear.pnlDollar).toBeCloseTo(-loss, 6);
    expect(bull.pnlDollar).toBeCloseTo(140 - cost.roundTripCost, 6);
    expect(base.pnlDollar).toBeCloseTo(-cost.roundTripCost, 6);
  });
});
