import { describe, it, expect } from 'vitest';
import { computePortfolioActions, thresholdsForRisk } from '@/lib/portfolio-actions';
import type { PortfolioHolding } from '@/types/scanner';

/** The gain and value behind a percentage on 1,000 paid: the loss mark works its own from these. */
const gainOf = (percent = 0) => ({ marketValue: 1000 + percent * 10, unrealisedPnl: percent * 10 });

// Minimal holding - the ranker only reads symbol, value, gain, unrealisedPnlPercent, riskState, signalScore,
// scoreDelta and portfolioWeight, so we cast a partial for the test.
const mk = (over: Partial<PortfolioHolding>): PortfolioHolding =>
  ({
    symbol: 'TST',
    quantity: 10,
    averagePrice: 100,
    currentPrice: 100,
    unrealisedPnlPercent: 0,
    portfolioWeight: 10,
    signalScore: 60,
    scoreDelta: 0,
    signalStatus: 'neutral',
    actionState: 'hold',
    rsi: 50,
    macdState: 'neutral',
    riskState: 'neutral',
    suggestedAction: '',
    explanation: {} as PortfolioHolding['explanation'],
    ...gainOf(over.unrealisedPnlPercent),
    ...over,
  }) as PortfolioHolding;

describe('thresholdsForRisk', () => {
  it('widens the loss line and delays profit-taking for aggressive users', () => {
    expect(thresholdsForRisk('conservative').cutLossPct).toBe(-5);
    expect(thresholdsForRisk('aggressive').cutLossPct).toBe(-12);
    expect(thresholdsForRisk('balanced').cutLossPct).toBe(-8);
    expect(thresholdsForRisk('aggressive').takeProfitPct).toBeGreaterThan(thresholdsForRisk('conservative').takeProfitPct);
  });
});

describe('computePortfolioActions', () => {
  it('says the score alone when its change was on other prices, and never calls that a first scan', () => {
    const said = (over: Partial<PortfolioHolding>) =>
      computePortfolioActions({ holdings: [mk({ symbol: 'NVDA', riskState: 'invalidated', unrealisedPnlPercent: -4, ...over })] })[0].detail;
    expect(said({ scoreDelta: null, changeLeftOut: true })).toContain('Score 60.');
    expect(said({ scoreDelta: null })).toContain('Score 60 (first scan).');
  });

  it('raises an exit when the thesis is invalidated, as the top item', () => {
    const actions = computePortfolioActions({
      holdings: [mk({ symbol: 'NVDA', riskState: 'invalidated', unrealisedPnlPercent: -4 })],
    });
    expect(actions[0].kind).toBe('exit_invalidated');
    expect(actions[0].urgency).toBe('exit');
    expect(actions[0].symbol).toBe('NVDA');
  });

  it('flags a poor performer past the loss line as a cut-loss', () => {
    const actions = computePortfolioActions({ holdings: [mk({ symbol: 'AMD', unrealisedPnlPercent: -10 })] });
    expect(actions[0].kind).toBe('cut_loss');
    expect(actions[0].urgency).toBe('urgent');
  });

  it('prompts taking profit on an extended winner', () => {
    const actions = computePortfolioActions({ holdings: [mk({ symbol: 'PLTR', unrealisedPnlPercent: 30, riskState: 'overextended' })] });
    expect(actions[0].kind).toBe('take_profit');
  });

  it('flags an over-concentrated position', () => {
    const actions = computePortfolioActions({ holdings: [mk({ symbol: 'MSFT', portfolioWeight: 45 })], maxPositionPct: 20 });
    expect(actions[0].kind).toBe('trim_concentration');
  });

  it('ranks protect-capital moves above grow-capital moves', () => {
    const actions = computePortfolioActions({
      holdings: [
        mk({ symbol: 'WIN', unrealisedPnlPercent: 30, riskState: 'overextended' }), // take_profit (opportunity)
        mk({ symbol: 'BROKE', riskState: 'invalidated', unrealisedPnlPercent: -5 }), // exit (protect)
        mk({ symbol: 'ADD', riskState: 'opportunity', scoreDelta: 5 }), // add (opportunity)
      ],
    });
    expect(actions[0].symbol).toBe('BROKE');
    expect(actions[0].urgency).toBe('exit');
  });

  it('surfaces idle cash only when nothing urgent competes', () => {
    const withUrgent = computePortfolioActions({
      holdings: [mk({ symbol: 'X', riskState: 'invalidated' })],
      cashAvailable: 5000,
      equity: 6000,
    });
    expect(withUrgent.some((a) => a.kind === 'deploy_cash')).toBe(false);

    const calm = computePortfolioActions({ holdings: [], cashAvailable: 5000, equity: 6000 });
    expect(calm.some((a) => a.kind === 'deploy_cash')).toBe(true);
  });

  it('returns a reassuring all-clear when nothing needs action', () => {
    const actions = computePortfolioActions({ holdings: [mk({ symbol: 'CALM', unrealisedPnlPercent: 3, riskState: 'neutral', portfolioWeight: 8 })] });
    expect(actions).toHaveLength(1);
    expect(actions[0].kind).toBe('all_clear');
  });
});

describe('a default is called a default (V5-062)', () => {
  const winner = mk({ symbol: 'AMD', unrealisedPnlPercent: 337.9, riskState: 'neutral', signalScore: 52, scoreDelta: 29 });
  const detail = (riskComfort?: 'balanced') => computePortfolioActions({ holdings: [winner], riskComfort } as never).find((a) => a.kind === 'take_profit')!.detail;
  it('with no setting of the reader\'s own, says they have not set a level and that +18% is Lyra\'s default', () => {
    expect(detail()).toContain('You have not set a level for it');
    expect(detail()).toContain("Lyra's default mark is +");
    expect(detail()).not.toContain('At or past the');
  });
  it('with a risk setting, names it as the reader\'s own', () => {
    expect(detail('balanced')).toContain('for your risk setting');
  });
});
