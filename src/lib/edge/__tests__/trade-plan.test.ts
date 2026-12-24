import { describe, it, expect } from 'vitest';
import { buildTradePlan, renderTradePlanText, withMeasuredExpectancyOnly } from '../trade-plan';

const base = {
  symbol: 'DEMO',
  entryPrice: 10,
  stopPrice: 9,
  accountSize: 5000,
  riskPercentPerTrade: 1,
  maxPositionPct: 20,
};

describe('buildTradePlan sizing', () => {
  it('sizes risk-first off the stop distance and floors to whole shares', () => {
    // risk$ = 1% of 5000 = 50, less $6 of brokerage; $1 to the stop and $0.052 of slip a share: 41.8 shares.
    // concentration cap = 20% of 5000 / 10 = 100 shares (not binding).
    const p = buildTradePlan(base);
    expect(p.riskDollars).toBe(50);
    expect(p.shares).toBe(41);
    expect(p.positionValue).toBe(410);
    expect(p.flags).not.toContain('over-concentration');
  });

  it('caps size at the concentration limit and flags it', () => {
    // Tight stop makes risk-based size huge; concentration cap must bind.
    const p = buildTradePlan({ ...base, stopPrice: 9.9 }); // stop distance 0.10 => risk-based 500 shares
    // concentration cap = 100 shares
    expect(p.shares).toBe(100);
    expect(p.flags).toContain('over-concentration');
  });

  it('flags capital-too-small when one whole share is out of reach', () => {
    // $600 stock, 20% of a $500 account = $100 < one share.
    const p = buildTradePlan({ ...base, entryPrice: 600, stopPrice: 540, accountSize: 500 });
    expect(p.shares).toBe(0);
    expect(p.flags).toContain('capital-too-small');
  });

  it('falls back to the concentration cap and flags a missing stop', () => {
    const p = buildTradePlan({ symbol: 'X', entryPrice: 10, accountSize: 5000, riskPercentPerTrade: 1 });
    expect(p.flags).toContain('stop-missing');
    expect(p.stopDistancePct).toBeNull();
    expect(p.worstCaseLossDollars).toBeNull();
    // sized by the default 20% cap: 100 shares
    expect(p.shares).toBe(100);
  });

  it('computes the loss at the stop with the whole cost to buy and sell, inside the risk budget', () => {
    const p = buildTradePlan(base);
    // 41 shares * $1 stop distance, $6 of brokerage and $2.13 of slip.
    expect(p.worstCaseLossDollars).toBe(49.13);
  });

  it('flags a very wide stop', () => {
    const p = buildTradePlan({ ...base, stopPrice: 6 }); // 40% below entry
    expect(p.flags).toContain('wide-stop');
  });
});

describe('buildTradePlan gain at the target and the price that covers costs', () => {
  it('is what is kept at the target after the cost to buy and sell', () => {
    // 41 shares bought at 10, sold at 13: 123 before costs.
    const p = buildTradePlan({ ...base, targetPrice: 13 });
    expect(p.shares).toBe(41);
    expect(p.gainAtTargetDollars).toBe(Math.round((123 - p.cost.roundTripCost) * 100) / 100);
    expect(p.gainAtTargetDollars).toBeLessThan(123);
  });

  it('has no gain without a target above the entry', () => {
    expect(buildTradePlan(base).gainAtTargetDollars).toBeNull();
    expect(buildTradePlan({ ...base, targetPrice: 10 }).gainAtTargetDollars).toBeNull();
    expect(buildTradePlan({ ...base, targetPrice: 9.5 }).gainAtTargetDollars).toBeNull();
  });

  it('can be a loss when the target barely clears the entry', () => {
    const p = buildTradePlan({ ...base, targetPrice: 10.01 });
    expect(p.gainAtTargetDollars).toBeLessThan(0);
  });

  it('prices the sale that pays for the round trip, to the cent', () => {
    const p = buildTradePlan(base);
    expect(p.costsCoveredPrice).toBe(Math.round((10 + p.cost.roundTripCost / 41) * 100) / 100);
    expect(p.costsCoveredPrice).toBeGreaterThan(10);
  });

  it('keeps four places for a price under a dollar', () => {
    const p = buildTradePlan({ ...base, entryPrice: 0.5, stopPrice: 0.45 });
    expect(p.shares).toBeGreaterThan(0);
    expect(p.costsCoveredPrice).toBe(Math.round((0.5 + p.cost.roundTripCost / p.shares) * 10_000) / 10_000);
  });

  it('has neither when no share fits', () => {
    const p = buildTradePlan({ ...base, entryPrice: 6000, stopPrice: 5900, targetPrice: 7000 });
    expect(p.shares).toBe(0);
    expect(p.gainAtTargetDollars).toBeNull();
    expect(p.costsCoveredPrice).toBeNull();
  });
});

describe('buildTradePlan cost + expectancy', () => {
  it('flags cost drag on a tiny cross-currency position', () => {
    const p = buildTradePlan({
      symbol: 'AU', entryPrice: 20, stopPrice: 18, accountSize: 400, riskPercentPerTrade: 5,
      crossCurrency: true, liquidity: 20,
    });
    expect(p.flags).toContain('cost-drag-high');
  });

  it('flags negative expectancy only from measured history', () => {
    const outcome = { winRatePct: 70, avgWinPct: 2, avgLossPct: 8 };
    const measured = buildTradePlan({ ...base, outcome, provenance: 'measured' });
    expect(measured.expectancy?.edge).toBe('negative');
    expect(measured.flags).toContain('negative-expectancy');
    expect(measured.notes.some((note) => /negative expectancy/.test(note))).toBe(true);
    expect(renderTradePlanText(measured)).toContain('negative-expectancy');
  });

  it('raises no negative-expectancy flag and no note on illustrative rates', () => {
    const p = buildTradePlan({ ...base, outcome: { winRatePct: 70, avgWinPct: 2, avgLossPct: 8 }, provenance: 'illustrative' });
    expect(p.expectancy?.edge).toBe('negative');
    expect(p.provenance).toBe('illustrative');
    expect(p.flags).not.toContain('negative-expectancy');
    expect(p.notes.some((note) => /negative expectancy/.test(note))).toBe(false);
    expect(renderTradePlanText(p)).not.toContain('negative-expectancy');
  });

  it('flags cost-exceeds-edge when friction wipes out a thin positive edge', () => {
    // small position (high friction %) with a tiny positive gross edge
    const p = buildTradePlan({
      symbol: 'THIN', entryPrice: 5, stopPrice: 4.5, accountSize: 300, riskPercentPerTrade: 5,
      crossCurrency: true, liquidity: 15,
      outcome: { winRatePct: 52, avgWinPct: 1.5, avgLossPct: 1.3 }, provenance: 'measured',
    });
    expect(p.expectancy?.edge).toBe('positive');
    expect(p.expectancyNetPct).not.toBeNull();
    expect(p.flags).toContain('cost-exceeds-edge');
  });

  it('raises no flag and no note of any kind from rates that were not measured', () => {
    const thin = { symbol: 'THIN', entryPrice: 5, stopPrice: 4.5, accountSize: 300, riskPercentPerTrade: 2, crossCurrency: true, liquidity: 15 };
    const rates = [
      { winRatePct: 52, avgWinPct: 1.5, avgLossPct: 1.3 },
      { winRatePct: 70, avgWinPct: 2, avgLossPct: 8 },
      { winRatePct: 74, avgWinPct: 12.7, avgLossPct: 7.1 },
      { winRatePct: 0, avgWinPct: 0, avgLossPct: 0 },
    ];
    for (const plan of [thin, base]) {
      const without = buildTradePlan(plan);
      for (const outcome of rates) {
        for (const provenance of ['illustrative', undefined] as const) {
          const p = buildTradePlan({ ...plan, outcome, provenance });
          expect([p.flags, p.notes]).toEqual([without.flags, without.notes]);
        }
      }
    }
  });

  it('marks concept-stage names lottery-tier', () => {
    const p = buildTradePlan({ ...base, lifecycleStage: 'concept' });
    expect(p.flags).toContain('lottery-tier');
  });

  it('reports reward-to-risk and break-even win rate when a target is set', () => {
    const p = buildTradePlan({ ...base, targetPrice: 13 });
    // 41 shares, $8.13 to buy and sell: $123 - $8.13 = $114.87 at the target, $41 + $8.13 = $49.13 at the stop.
    expect(p.rMultipleToTarget).toBe(2.34);
    expect(p.breakEvenWinRatePct).toBeCloseTo(29.96, 2);
  });

  it('provenance is none when no outcome is supplied', () => {
    const p = buildTradePlan(base);
    expect(p.provenance).toBe('none');
    expect(p.expectancy).toBeNull();
  });
});

describe('buildTradePlan portfolio guards', () => {
  it('leaves portfolio heat null and unflagged when no open-position context is given', () => {
    const p = buildTradePlan(base);
    expect(p.portfolioHeatPct).toBeNull();
    expect(p.themeExposurePct).toBeNull();
    expect(p.flags).not.toContain('portfolio-heat-high');
    expect(p.flags).not.toContain('theme-concentration');
  });

  it('flags portfolio-heat-high when adding this position over-deploys the account', () => {
    // 41-share $410 position + $4000 already open = 88.2% of a $5000 account (> 80%).
    const p = buildTradePlan({ ...base, openPositionsValue: 4000 });
    expect(p.portfolioHeatPct).toBe(88.2);
    expect(p.flags).toContain('portfolio-heat-high');
  });

  it('does not flag heat when total deployment stays under the ceiling', () => {
    const p = buildTradePlan({ ...base, openPositionsValue: 1000 }); // (1000+410)/5000 = 28.2%
    expect(p.portfolioHeatPct).toBe(28.2);
    expect(p.flags).not.toContain('portfolio-heat-high');
  });

  // 20 Dec ruling: the account is the whole account, cash plus holdings, so only the cash buys.
  it('buys only with the cash, the account less what is held, so the book is never over 100% invested', () => {
    // $4,800 held of a $5,000 account leaves $200: 20 shares at $10, not the 41 the risk budget allows.
    const p = buildTradePlan({ ...base, openPositionsValue: 4800 });
    expect(p.shares).toBe(20);
    expect(p.positionValue).toBe(200);
    expect(p.portfolioHeatPct).toBe(100);
    expect(p.flags).not.toContain('exceeds-account');
  });

  it('fits no share when everything is already held', () => {
    const p = buildTradePlan({ ...base, openPositionsValue: 5000 });
    expect(p.shares).toBe(0);
    expect(p.flags).toContain('capital-too-small');
    expect(p.portfolioHeatPct).toBe(100);
  });

  // Lyra-walk, 21 Dec: $1,000 cash beside $19,000 held, NVDA at $182.40, stop $170, 10% in one name.
  it('says the cash, not the one-name limit, holds the size when the cash binds', () => {
    const p = buildTradePlan({ symbol: 'NVDA', entryPrice: 182.4, stopPrice: 170, accountSize: 20000, riskPercentPerTrade: 1, maxPositionPct: 10, openPositionsValue: 19000 });
    // Cash buys 5.48, the 10% limit 10.96 and the risk budget 14.8: the cash binds.
    expect(p.shares).toBe(5);
    expect(p.flags).toContain('cash-limited');
    expect(p.flags).not.toContain('over-concentration');
  });

  it('rounds part shares down, so the plan never spends more than the cash', () => {
    // $1,000 cash at $6 is 166.67 shares rounded, $1,000.02: rounded down it is 166.66, $999.96.
    const p = buildTradePlan({ symbol: 'X', entryPrice: 6, accountSize: 5000, riskPercentPerTrade: 1, maxPositionPct: 50, wholeSharesOnly: false, openPositionsValue: 4000 });
    expect(p.shares).toBe(166.66);
    expect(p.positionValue).toBe(999.96);
    expect(p.flags).not.toContain('exceeds-account');
  });

  it('takes the whole account as cash when no holdings are given', () => {
    expect(buildTradePlan(base).shares).toBe(41);
    expect(buildTradePlan({ ...base, openPositionsValue: 0 }).shares).toBe(41);
  });

  it('flags theme-concentration when same-theme exposure exceeds the cap', () => {
    // $410 position + $1800 already in the same theme = 44.2% of the account (> 40%).
    const p = buildTradePlan({ ...base, sameThemeValue: 1800, themeLabel: 'nuclear-uranium' });
    expect(p.themeExposurePct).toBe(44.2);
    expect(p.flags).toContain('theme-concentration');
    expect(p.notes.join(' ')).toContain('nuclear-uranium');
  });
});

describe('renderTradePlanText', () => {
  it('renders a neutral, research-only summary with no advice verbs', () => {
    const text = renderTradePlanText(buildTradePlan({ ...base, targetPrice: 13, outcome: { winRatePct: 60, avgWinPct: 10, avgLossPct: 5 }, provenance: 'illustrative' }));
    expect(text).toContain('research only');
    expect(text).toContain('DEMO');
    expect(text.toLowerCase()).not.toMatch(/\byou should\b|\bbuy now\b|\bsell now\b/);
  });
});

describe('expectancy leaves the engine as a figure only from measured history', () => {
  const outcome = { winRatePct: 60, avgWinPct: 10, avgLossPct: 5 };

  it('copies "not enough history yet", and no expected return, on illustrative base rates', () => {
    const plan = buildTradePlan({ ...base, targetPrice: 13, outcome, provenance: 'illustrative' });
    expect(plan.expectancy).not.toBeNull();
    const text = renderTradePlanText(plan);
    expect(text).toContain('- Expectancy: not enough history yet.');
    expect(text).not.toContain(`${plan.expectancy?.expectedValuePct}% per trade`);
    expect(text).not.toMatch(/Expectancy \(illustrative\)/);
  });

  it('copies the same words when there is no history at all', () => {
    const text = renderTradePlanText(buildTradePlan({ ...base, outcome: null }));
    expect(text).toContain('- Expectancy: not enough history yet.');
  });

  it('copies the measured figure, gross and net of friction', () => {
    const plan = buildTradePlan({ ...base, targetPrice: 13, outcome, provenance: 'measured' });
    const text = renderTradePlanText(plan);
    expect(text).toContain(`- Expectancy (measured): ${plan.expectancy?.expectedValuePct}% per trade gross, ${plan.expectancyNetPct}% net of friction.`);
    expect(text).not.toContain('not enough history yet');
  });

  it('copies how past signals turned out where there is no measured expectancy', () => {
    const text = renderTradePlanText(buildTradePlan(base), '4 of 6 separate setups like this rose above costs after 20 trading days');
    expect(text).toContain('- 4 of 6 separate setups like this rose above costs after 20 trading days.');
    expect(text).not.toContain('Expectancy');
  });

  it('hands the AI tool a plan without the number unless it was measured', () => {
    const illustrative = withMeasuredExpectancyOnly(buildTradePlan({ ...base, outcome, provenance: 'illustrative' }));
    expect(illustrative.expectancy).toBeNull();
    expect(illustrative.expectancyNetPct).toBeNull();
    expect(illustrative.provenance).toBe('illustrative');
    const measured = buildTradePlan({ ...base, outcome, provenance: 'measured' });
    expect(withMeasuredExpectancyOnly(measured)).toBe(measured);
  });
});
