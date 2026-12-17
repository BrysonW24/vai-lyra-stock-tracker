import { describe, expect, it } from 'vitest';
import { calculateCompoundingProjection, calculateExposureImpact, calculatePositionSizing, calculateRiskReward, type TradeInputs } from '@/lib/simulation';
import type { PortfolioHolding } from '@/types/scanner';

/** Audit v3 D34, D35, worked by hand. Cash 5,000, buy 2,000 of a stock. */
const inputs: TradeInputs = { availableCash: 5000, ticker: 'AMD', tradeAmount: 2000, entryPrice: 100, stopPercent: 6, targetPercent: 14, holdingPeriodDays: 21 };

describe('simulation weight and exposure', () => {
  it('the position is 40.0% of the 5,000 entered, not 28.6% of 7,000', () => {
    // 2,000 / 5,000 = 0.40
    const weight = calculateRiskReward(inputs, calculatePositionSizing(inputs)).positionWeightPercent;
    expect(weight).toBeCloseTo(40, 6);
    expect(calculateExposureImpact(inputs, null).newPositionWeight).toBeCloseTo(40, 6);
  });

  it('with 10,000 of holdings, exposure after the buy is 12,000 of 15,000 = 80.0%, not 171.4%', () => {
    // capital = 5,000 cash + 10,000 holdings = 15,000; holdings after the buy = 10,000 + 2,000
    const holdings = [{ symbol: 'NVDA', marketValue: 10000 }] as unknown as PortfolioHolding[];
    expect(calculateExposureImpact(inputs, holdings).totalExposureAfterTrade).toBeCloseTo(80, 6);
  });

  it('never exceeds 100% when the trade fits in cash', () => {
    const holdings = [{ symbol: 'NVDA', marketValue: 1 }] as unknown as PortfolioHolding[];
    expect(calculateExposureImpact({ ...inputs, tradeAmount: 5000 }, holdings).totalExposureAfterTrade).toBeCloseTo(100, 6);
  });
});

describe('compounding projection', () => {
  it('starts at month 0 with no growth, so 12 months of 3% end at 1.03^12', () => {
    const months = calculateCompoundingProjection(10000, 3, 12);
    expect(months).toHaveLength(13);
    expect(months[0].endBalance).toBe(10000);
    expect(months[12].endBalance).toBeCloseTo(10000 * 1.03 ** 12, 6);
    expect(Math.round(months[12].endBalance)).toBe(14258);
  });
});
