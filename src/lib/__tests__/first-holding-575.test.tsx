// @vitest-environment jsdom
/** Row 575: right after a first holding Home read a red "1 urgent: MSFT is 100% of your book" and "WINNER MSFT -4.7%". */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MetricStrip } from '@/components/MetricStrip';
import { demoDashboardData } from '@/lib/demo-data';
import { computePortfolioActions } from '@/lib/portfolio-actions';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const mk = (over: Partial<PortfolioHolding>): PortfolioHolding =>
  ({
    symbol: 'MSFT',
    quantity: 10,
    averagePrice: 100,
    currentPrice: 100,
    marketValue: 1000,
    unrealisedPnl: 0,
    unrealisedPnlPercent: 0,
    portfolioWeight: 100,
    signalScore: 60,
    scoreDelta: 0,
    signalStatus: 'neutral',
    actionState: 'hold',
    rsi: 50,
    macdState: 'neutral',
    riskState: 'neutral',
    suggestedAction: '',
    explanation: {} as PortfolioHolding['explanation'],
    ...over,
  }) as PortfolioHolding;

describe('a book of one name', () => {
  it('is not called concentrated: 100% of one holding is arithmetic, not a finding', () => {
    const actions = computePortfolioActions({ holdings: [mk({})], maxPositionPct: 20 });
    expect(actions.map((a) => a.kind)).not.toContain('trim_concentration');
    expect(actions.some((a) => a.urgency === 'urgent')).toBe(false);
  });

  it('two lots of the same name are still one name', () => {
    const actions = computePortfolioActions({ holdings: [mk({ portfolioWeight: 60 }), mk({ portfolioWeight: 40 })], maxPositionPct: 20 });
    expect(actions.map((a) => a.kind)).not.toContain('trim_concentration');
  });

  it('a name that is too large beside others still is flagged', () => {
    const actions = computePortfolioActions({ holdings: [mk({ symbol: 'MSFT', portfolioWeight: 70 }), mk({ symbol: 'AMD', portfolioWeight: 30 })], maxPositionPct: 20 });
    expect(actions.map((a) => a.kind)).toContain('trim_concentration');
  });

  it('two names at 99.5 and 0.5 are not a one-name book', () => {
    const actions = computePortfolioActions({ holdings: [mk({ symbol: 'MSFT', portfolioWeight: 99.6 }), mk({ symbol: 'AMD', portfolioWeight: 0.4 })], maxPositionPct: 20 });
    expect(actions.map((a) => a.kind)).toContain('trim_concentration');
  });
});

describe('the Winner tile', () => {
  const [first] = demoDashboardData.signals;
  const book = (holdings: PortfolioHolding[]) => ({ ...demoDashboardData, mode: 'supabase', signals: [first], portfolio: holdings }) as unknown as DashboardData;
  const faces = (data: DashboardData) => {
    vi.useFakeTimers();
    const view = render(<MetricStrip data={data} />);
    let seen = view.container.textContent ?? '';
    for (let i = 0; i < 40; i++) {
      act(() => void vi.advanceTimersByTime(1500));
      seen += view.container.textContent ?? '';
    }
    return seen;
  };

  it('names nobody when every priced holding is down', () => {
    const seen = faces(book([mk({ unrealisedPnlPercent: -4.7, unrealisedPnl: -47, currentPrice: 95.3, marketValue: 953 })]));
    expect(seen).toContain('None up yet');
    expect(seen).not.toMatch(/Winner\s*MSFT/);
  });

  it('names the holding that is up', () => {
    const seen = faces(book([mk({ unrealisedPnlPercent: 6.2, unrealisedPnl: 62, currentPrice: 106.2, marketValue: 1062 })]));
    expect(seen).toMatch(/Winner\s*MSFT/);
    expect(seen).not.toContain('None up yet');
  });
});
