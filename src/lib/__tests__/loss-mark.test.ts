/** One loss mark and one percentage, on every list that flags a loss. */
import { describe, expect, it } from 'vitest';
import { lossMark, lossRead, withRisk } from '@/lib/loss-mark';
import { computeNextBestActions } from '@/lib/next-best-actions';
import { computePortfolioActions, thresholdsForRisk } from '@/lib/portfolio-actions';
import { reachedItems, reportNextActions, reportPortfolioActions } from '@/lib/today';
import type { PortfolioHolding } from '@/types/scanner';

/** 1,000 paid, this far below it. The stored percentage says 0, so only the gain over cost can flag it. */
const down = (percent: number, over: Partial<PortfolioHolding> = {}) =>
  ({
    symbol: 'TST', quantity: 10, averagePrice: 100, currentPrice: 100 - percent, marketValue: 1000 - percent * 10, unrealisedPnl: -percent * 10,
    unrealisedPnlPercent: 0, portfolioWeight: 10, signalScore: 60, scoreDelta: 0, riskState: 'neutral', currency: 'USD', priceAsOf: '2026-12-22T00:00:00Z', ...over,
  }) as PortfolioHolding;

const next = (holding: PortfolioHolding, riskComfort?: string) =>
  computeNextBestActions({ signals: [], portfolio: [holding], watchlist: [], profile: { riskComfort } }).find((a) => a.kind === 'review_position');
const book = (holding: PortfolioHolding, riskComfort?: string, direct = false) =>
  computePortfolioActions({ holdings: [holding], riskComfort, direct }).find((a) => a.kind === 'cut_loss');
const today = (holding: PortfolioHolding, riskComfort?: string) =>
  reachedItems({
    mode: 'supabase', holdings: [holding], watchlist: [], watchedSymbols: [], signals: [], events: [], calendarSource: 'live', baseCurrency: 'USD',
    riskComfort, now: new Date('2026-12-22T06:00:00Z'),
  }).find((item) => item.text.includes('loss line'));

const MARKS: Array<[string | undefined, number]> = [['conservative', -5], ['balanced', -8], [undefined, -8], ['aggressive', -12], ['experimental', -12]];

describe.each(MARKS)('risk setting %s', (risk, mark) => {
  it(`flags at ${mark}% on every list, and not a tenth of a percent before it`, () => {
    expect(lossMark(risk)).toBe(mark);
    expect(thresholdsForRisk(risk).cutLossPct).toBe(mark);
    for (const list of [next, book, today]) {
      expect(list(down(-mark), risk)).toBeTruthy();
      expect(list(down(-mark - 0.1), risk)).toBeUndefined();
    }
  });

  it('says whose mark it is, in both forms and as Today restates it', () => {
    const held = down(20);
    const said = [
      next(held, risk)!.detail,
      book(held, risk)!.detail,
      book(held, risk, true)!.detail,
      reportNextActions([next(held, risk)!])[0].detail,
      reportPortfolioActions([book(held, risk)!], [held], risk)[0].detail,
    ];
    for (const line of said) {
      expect(line).toContain(`${Math.abs(mark)}%`);
      expect(line).toContain(risk ? 'from your own risk setting' : "by Lyra's default");
      expect(line).not.toContain(risk ? "Lyra's default" : 'your own risk setting');
    }
  });
});

describe('the percentage', () => {
  it('is the gain over what was paid, the same on every list', () => {
    const held = down(13.4);
    expect(lossRead(held)!.pct).toBeCloseTo(-13.4, 9);
    expect(next(held)!.title).toBe('TST is down 13.4%');
    expect(book(held)!.title).toContain('-13.4%');
    expect(today(held)!.text).toContain('-13.4%');
    expect(reportPortfolioActions([book(held)!], [held])[0].detail).toContain('-13.4%');
  });

  it.each([
    ['no cost saved', { averagePrice: 0, unrealisedPnl: Number.NaN }],
    ['the whole value read as gain', { averagePrice: 0, unrealisedPnl: 500 }],
    ['no price', { marketValue: Number.NaN, unrealisedPnl: Number.NaN }],
    ['splits still being read', { splitCheck: 'pending' }],
    ['splits that could not be read', { splitCheck: 'failed' }],
    ['a share count unclear after a split', { splitUnclear: true }],
  ] as Array<[string, Partial<PortfolioHolding>]>)('is not stated, and nothing is flagged, with %s', (_, over) => {
    const held = down(50, over);
    expect(lossRead(held)).toBeNull();
    for (const list of [next, book, today]) expect(list(held)).toBeUndefined();
  });

  it('is not stated for a share while one of its lots has an unclear share count', () => {
    const lots = [down(50), down(50, { splitUnclear: true })];
    expect(computeNextBestActions({ signals: [], portfolio: lots, watchlist: [] }).map((a) => a.kind)).not.toContain('review_position');
  });
});

describe('whose risk setting a list uses', () => {
  it("is the account's own where it is given, and the browser's only where it is not", () => {
    const browser = { riskComfort: 'aggressive', watchlistCount: 2 };
    expect(withRisk(browser, 'conservative')).toEqual({ riskComfort: 'conservative', watchlistCount: 2 });
    expect(withRisk(browser, null)?.riskComfort).toBeUndefined();
    expect(withRisk(browser)).toBe(browser);
    expect(withRisk(null, 'conservative')).toEqual({ riskComfort: 'conservative' });
  });
});
