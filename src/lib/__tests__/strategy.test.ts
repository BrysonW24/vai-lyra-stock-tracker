import { describe, expect, it } from 'vitest';
import { PRESET_STRATEGIES, getStrategyById, getStrategyList, matchStrategy, rsiRange, ruleRow, withRsiRange } from '@/lib/strategy';
import { demoDashboardData } from '@/lib/demo-data';

const demoSignals = demoDashboardData.signals;

/**
 * Regression guard for the StrategyLab "0 current matches on every load" bug.
 *
 * The percentage-field thresholds (distanceFromLow, priceVsSma20/50/200) used to be
 * stored as fractions (0.12, -0.08, 0.02) while the SignalRow fields they compare
 * against are already whole percentages (a 4.2 means 4.2%). That mismatch meant the
 * default strategy never matched anything, even though the Radar surfaced those same
 * tickers as strong setups. These tests assert the units now agree.
 */
describe('PRESET_STRATEGIES unit alignment', () => {
  it('exposes the oversold-recovery strategy as the default (first) preset', () => {
    expect(PRESET_STRATEGIES[0].id).toBe('momentum-recovery');
    expect(getStrategyById('momentum-recovery')).toBeDefined();
  });

  it('default strategy returns a non-zero match count against the demo signals', () => {
    const strategy = getStrategyById('momentum-recovery');
    expect(strategy).toBeDefined();
    const matches = matchStrategy(strategy!, demoSignals);
    expect(matches.length).toBeGreaterThan(0);
  });

  it('matches AMD, a clear oversold-recovery setup, in the demo data', () => {
    // AMD: rsi 46.4 (in 30-50), rsiDelta +4.3, histDelta +0.39, distanceFromLow 4.2%,
    // volumeRatio 1.18 - a textbook beaten-down-name-turning-up row.
    const strategy = getStrategyById('momentum-recovery')!;
    const matches = matchStrategy(strategy, demoSignals);
    expect(matches.map((m) => m.symbol)).toContain('AMD');
  });

  it('keeps percentage-field thresholds in whole-percent units, not fractions', () => {
    // The bug signature was a sub-1 threshold over a field that ranges in whole percent.
    // distanceFromLow demo values run 4-18, so a threshold of 0.12 can never be met.
    const strategy = getStrategyById('momentum-recovery')!;
    const distanceRule = strategy.rules.find((rule) => rule.field === 'distanceFromLow');
    expect(distanceRule).toBeDefined();
    expect(distanceRule!.value).toBe(12);
  });

  it('every preset returns a number of matches (never throws on the demo set)', () => {
    for (const strategy of PRESET_STRATEGIES) {
      const matches = matchStrategy(strategy, demoSignals);
      expect(Array.isArray(matches)).toBe(true);
      expect(matches.length).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('the preset once called Earnings Caution', () => {
  it('keeps its stored id and is named for what it checks, never for earnings Lyra has no date for', () => {
    const preset = getStrategyById('earnings-caution');
    expect(preset?.name).toBe('High score, flat momentum');
    expect(preset?.rules.map((rule) => rule.field)).toEqual(['score', 'status', 'rsiDelta']);
    expect(`${preset?.name} ${preset?.description}`).not.toMatch(/earnings/i);
  });

  it('says one plain line, the one setup says (ruling, 21 Dec); its figures are its rules', () => {
    const preset = getStrategyById('earnings-caution');
    expect(preset?.description).toBe('Scores well, but momentum is flat.');
    expect(preset?.rules).toEqual([
      { field: 'score', operator: 'gte', value: 70 },
      { field: 'status', operator: 'eq', value: 'watchlist_setup' },
      { field: 'rsiDelta', operator: 'between', value: [-5, 5] },
    ]);
  });
});

describe('a rule set in words', () => {
  const rows = (id: string) => getStrategyById(id)!.rules.map((rule) => Object.values(ruleRow(rule)).join(': '));

  it('writes every rule from its own figures', () => {
    expect(rows('momentum-recovery')).toEqual(['RSI between: 30 and 50', 'RSI: Rising', 'MACD histogram: Rising', 'Price: Within 12% of its 60-day low', 'Volume: At least 0.9x usual']);
    expect(rows('oversold-bounce')).toEqual(['RSI below: 30', 'Volume: At least 1.2x usual', 'Price: More than 8% below its 20-day average']);
    expect(rows('trend-continuation')).toEqual(['RSI between: 50 and 70', 'MACD histogram: Rising', 'Price: More than 2% above its 200-day average', 'Volume: At least 1x usual']);
    expect(rows('breakout-watch')).toEqual(['RSI between: 40 and 60', 'Price: Within 2% of its 200-day average', 'Volume: At least 1.1x usual', 'Price: Less than 5% above its 50-day average']);
    expect(rows('overextended-risk')).toEqual(['RSI above: 70', 'RSI: Falling', 'MACD histogram: Falling']);
    expect(rows('earnings-caution')).toEqual(['Score: 70 or more', 'Setup: Watchlist Setup', 'RSI change between: -5 and 5']);
    expect(rows('high-hype-low-confirmation')).toEqual(['Score: 75 or more', 'MACD histogram: Up no more than 0.01', 'Volume: Under 1x usual', 'Setup: Not Strong Setup']);
  });

  it('says nothing in the short words that no rule checks, and predicts nothing', () => {
    for (const { short, about, rules } of PRESET_STRATEGIES) {
      const words = `${short} ${about}`;
      expect(words).not.toMatch(/imminent|ride|potential|reversal|pullback|tight range|earnings|talked/i);
      if (/volume/i.test(words)) expect(rules.some((rule) => rule.field === 'volumeRatio')).toBe(true);
      if (/200-day/.test(words)) expect(rules.some((rule) => rule.field === 'priceVsSma200')).toBe(true);
    }
  });
});

describe('the RSI range of a rule set', () => {
  it('reads an open side as 0 or 100, and none without an RSI rule', () => {
    const range = (id: string) => rsiRange(getStrategyById(id)!);
    expect(range('momentum-recovery')).toEqual([30, 50]);
    expect(range('oversold-bounce')).toEqual([0, 30]);
    expect(range('overextended-risk')).toEqual([70, 100]);
    expect(range('earnings-caution')).toBeNull();
  });

  it('gives back the rule set as written at its own range, so "below 30" still leaves out 30', () => {
    const bounce = getStrategyById('oversold-bounce')!;
    const at30 = [{ ...demoSignals[0], rsi: 30, volumeRatio: 2, priceVsSma20: -10 }];
    expect(withRsiRange(bounce, [0, 30])).toBe(bounce);
    expect(matchStrategy(withRsiRange(bounce, [0, 30]), at30)).toHaveLength(0);
    expect(matchStrategy(withRsiRange(bounce, [0, 31]), at30)).toHaveLength(1);
  });
});

describe('what a preset claims', () => {
  it('carries no figure except the ones its rules check: no preset has been measured', () => {
    for (const { rules, ...preset } of PRESET_STRATEGIES) {
      expect(rules.length).toBeGreaterThan(0);
      expect(Object.entries(preset).filter(([, value]) => typeof value !== 'string')).toEqual([]);
    }
    for (const listed of getStrategyList()) expect(Object.values(listed).every((value) => typeof value === 'string')).toBe(true);
  });
});
