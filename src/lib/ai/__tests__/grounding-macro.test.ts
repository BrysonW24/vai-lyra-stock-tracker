/**
 * The MACRO grounding block (v0.57.0). The chat UI suggests macro questions
 * ("what regime are we in?") that the model previously could not answer from grounded
 * fact - the word "macro" appeared only in a comment. These pin the contract:
 * live snapshots ground the answer, sample snapshots are LABELED so the model must
 * disclose them, and no market argument means no macro claim at all.
 */
import { describe, expect, it } from 'vitest';
import { buildGrounding } from '../chat-context';
import { demoDashboardData } from '@/lib/demo-data';
import { demoMarketContext, type MarketContextSnapshot } from '@/lib/market-context';

const NOW = new Date('2026-07-18T00:30:00Z');

function liveMarket(): MarketContextSnapshot {
  return {
    ...demoMarketContext,
    source: 'live',
    regime: 'risk_off',
    vixPrice: 26.4,
    vixChangePct: 8.1,
    fearGreedIndex: 24,
    fearGreedLabel: 'Extreme Fear',
  };
}

describe('buildGrounding - MACRO block', () => {
  it('grounds live macro facts with the live tag', () => {
    const text = buildGrounding(demoDashboardData, NOW, liveMarket());
    expect(text).toContain('MACRO (live hourly snapshot):');
    expect(text).toContain('regime risk off');
    expect(text).toContain('VIX 26.4');
    expect(text).toContain('Fear&Greed 24 (Extreme Fear)');
  });

  it("gives each market figure its own day, and says so when none was stored", () => {
    const text = buildGrounding(demoDashboardData, NOW, { ...liveMarket(), yield10y: 4.21, sp500ChangePct: -0.42, nasdaqChangePct: -0.77, days: { vix: '2026-07-17', sp500: '2026-07-16', nasdaq: '2026-07-17' } });
    expect(text).toContain('VIX 26.4 (+8.10%) on 2026-07-17');
    expect(text).toContain('10Y 4.21% (day not stored)');
    expect(text).toContain('S&P500 -0.42% on 2026-07-16');
    expect(text).toContain('Nasdaq -0.77% on 2026-07-17');
  });

  it('leaves sample figures out of the grounding altogether (row 561)', () => {
    const sample = { ...demoMarketContext, source: 'sample' as const, vixPrice: 17.3, vixChangePct: 2.15, sp500ChangePct: 0.45, nasdaqChangePct: 0.82 };
    const text = buildGrounding(demoDashboardData, NOW, sample);
    expect(text).toContain('MACRO: the market strip on screen is SAMPLE data');
    expect(text).not.toContain('MACRO (live hourly snapshot)');
    for (const figure of ['17.3', '2.15', '0.45', '0.82', 'S&P500', 'VIX 1', 'regime neutral']) expect(text).not.toContain(figure);
  });

  it('omits the macro block entirely when no market snapshot is passed', () => {
    const text = buildGrounding(demoDashboardData, NOW);
    expect(text).not.toContain('MACRO (');
  });

  it('drops null fields instead of rendering them', () => {
    const market = { ...liveMarket(), yield10y: null, sp500ChangePct: null };
    const text = buildGrounding(demoDashboardData, NOW, market);
    expect(text).not.toContain('10Y');
    expect(text).not.toContain('null');
  });
});
