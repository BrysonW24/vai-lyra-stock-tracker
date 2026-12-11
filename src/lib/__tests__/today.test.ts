import { describe, it, expect } from 'vitest';
import { buildTodayLines, reportNextActions, reportPortfolioActions, type TodayInput } from '@/lib/today';
import { computeNextBestActions } from '@/lib/next-best-actions';
import { computePortfolioActions } from '@/lib/portfolio-actions';
import { buildLocalPortfolioHoldings, buildLocalWatchlistRows } from '@/lib/local-dashboard';
import { bookTotals, fxFromAudUsd } from '@/lib/portfolio-totals';
import type { SignalRow } from '@/types/scanner';

const now = new Date('2026-12-07T06:00:00Z');
const signal = (symbol: string, close: number, move: number, at = '2026-12-05T05:00:00Z', status = 'no_signal') =>
  ({ symbol, close, priceChange1d: move, lastUpdated: at, status, score: 50, scoreDelta: 0, rsi: 50 }) as SignalRow;

function input(over: { bought?: number; level?: number; at?: string } = {}): TodayInput {
  const signals = [signal('NVDA', 100, -2.3, over.at), signal('AMD', 100, 0.5, over.at)];
  const holdings = buildLocalPortfolioHoldings(
    ['NVDA', 'AMD'].map((symbol) => ({ symbol, quantity: 1, averageBuyPrice: over.bought ?? 100 })) as never,
    signals,
  );
  const watchlist = over.level ? buildLocalWatchlistRows([{ symbol: 'NVDA', targetBuyPrice: over.level }] as never, signals) : [];
  return {
    mode: 'solo',
    holdings,
    watchlist,
    watchedSymbols: watchlist.map((w) => w.symbol),
    signals,
    events: [],
    calendarSource: 'sample',
    maxPositionPct: 60,
    now,
  };
}
const line = (i: TodayInput, id: string) => buildTodayLines(i).find((l) => l.id === id)!;
const ADVICE = /consider|trim|tighten|buy|sell|bank some|exit|put some|review/i;

describe('Today', () => {
  it('uses the same dated conversion and included holding count as the book total', () => {
    const mixed = input();
    mixed.holdings[1] = { ...mixed.holdings[1], currency: 'AUD' };
    mixed.baseCurrency = 'USD';
    mixed.fx = fxFromAudUsd(0.5, '10 Dec');
    const book = bookTotals(mixed.holdings, 'USD', 0, mixed.fx);
    expect(book.value).toBe(150);
    const changed = line(mixed, 'changed');
    expect(changed.text).toContain('$150.00 in 2 holdings');
    expect(changed.note).toContain('10 Dec');
  });

  it('says nothing needs you when that is true', () => {
    expect(line(input(), 'needs').text).toBe('Nothing needs you today.');
    expect(line(input(), 'changed').text).toContain('1 up, 1 down. Largest move: NVDA -2.3%.');
  });

  it('does not claim "nothing" while a risk read is up, or when sizes could not be checked', () => {
    const risky = input();
    risky.holdings[0] = { ...risky.holdings[0], riskState: 'elevated_risk' };
    expect(line(risky, 'needs').text).toBe('NVDA: Lyra reads rising risk.');
    const mixed = input();
    mixed.holdings[0] = { ...mixed.holdings[0], currency: 'AUD' };
    expect(line(mixed, 'needs').text).toBe('Nothing reached in the figures Lyra has.');
    expect(line(mixed, 'needs').note).toContain('two currencies');
  });

  it('does not claim "nothing" on old prices', () => {
    const needs = line(input({ at: '2026-06-02T20:00:00Z' }), 'needs');
    expect(needs.text).toBe('Nothing reached in the figures Lyra has.');
    expect(needs.note).toContain('not current');
  });

  it('reports a level the reader set and a loss line, without advising', () => {
    const needs = line(input({ bought: 120, level: 120 }), 'needs');
    const said = [needs.text, ...(needs.more ?? [])].join(' ');
    expect(said).toContain('level you set');
    expect(said).toContain('loss line');
    expect(said).not.toMatch(ADVICE);
  });

  it('never shows the sample calendar against a real book', () => {
    expect(line(input(), 'ahead').text).toBe('This setup has no event calendar.');
  });

  it('draws the overseas line only when there is something to say', () => {
    expect(buildTodayLines(input()).map((l) => l.id)).toEqual(['changed', 'ahead', 'needs']);
    expect(line({ ...input(), overseas: 'Europe closed higher.' }, 'overseas').text).toBe('Europe closed higher.');
  });

  it('restates both lower blocks without instructions', () => {
    const i = input({ bought: 200, level: 120 });
    const cockpit = reportPortfolioActions(computePortfolioActions({ holdings: i.holdings }), i.holdings);
    const next = reportNextActions(
      computeNextBestActions({ signals: i.signals, portfolio: i.holdings, watchlist: i.watchlist, profile: { experienceLevel: 'beginner' } }),
    );
    expect(cockpit.length + next.length).toBeGreaterThan(1);
    for (const a of [...cockpit, ...next]) expect(`${a.title} ${a.detail}`.replace('buy zone', '')).not.toMatch(ADVICE);
  });
});
