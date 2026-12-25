/** The one line under Home: where its figures are from, and which close. */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { HomeFootLink, homeSource } from '@/components/simple/SimpleHome';
import { indexMove } from '@/components/simple/SimpleBook';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData, SignalRow } from '@/types/scanner';

// Saturday noon in Sydney: New York's last session is Friday 11 December.
const NOW = new Date('2026-12-12T01:00:00Z');
const row = (extra: Partial<SignalRow> = {}): SignalRow => ({
  ...demoDashboardData.signals[0]!, sample: false, scoredOn: 'daily', score: 70, priceDay: '2026-12-11', scoredDay: '2026-12-11', priceFinal: true, lastUpdated: '2026-12-11T23:00:00Z', ...extra,
});
const data = (signals: SignalRow[], extra: Partial<DashboardData> = {}): DashboardData => ({ ...demoDashboardData, mode: 'supabase', signals, portfolio: [], watchlist: [], ...extra });

describe('the line under Home', () => {
  it('names the prices, the scores and their close once, when they share it', () => {
    expect(homeSource(data([row(), row()]), NOW)).toBe("Prices: Yahoo Finance, scores: Lyra, Friday's close");
  });

  it('leaves the scores out when any is from another close, or keeps no day', () => {
    expect(homeSource(data([row(), row({ scoredDay: '2026-12-10' })]), NOW)).toBe("Prices: Yahoo Finance, Friday's close");
    expect(homeSource(data([row({ scoredDay: undefined })]), NOW)).toBe("Prices: Yahoo Finance, Friday's close");
  });

  it('gives the scores their own close while the prices are still moving', () => {
    const open = row({ priceFinal: false, scoredDay: '2026-12-10' });
    expect(homeSource(data([open, open]), NOW)).toBe('Prices: Yahoo Finance, session open, scores: Lyra, Thu 10 Dec close');
    expect(homeSource(data([open, row({ priceFinal: false, scoredDay: '2026-12-09' })]), NOW)).toBe('Prices: Yahoo Finance, session open');
  });

  it("names another source when a held name's price came from it", () => {
    const portfolio = [{ ...demoDashboardData.portfolio[0]!, priceSource: 'EODHD' }];
    expect(homeSource(data([row()], { portfolio }), NOW)).toBe("Prices: Yahoo Finance and EODHD, scores: Lyra, Friday's close");
  });

  it("speaks for the scanned names alone in Solo, where the book is priced on the device", () => {
    expect(homeSource(data([row()], { mode: 'solo' }), NOW)).toBe("Scanned prices: Yahoo Finance, scores: Lyra, Friday's close");
  });

  it('names no source over samples or a failed read', () => {
    expect(homeSource(data([row({ sample: true })]), NOW)).toBeUndefined();
    expect(homeSource(data([row()], { unavailable: true }), NOW)).toBeUndefined();
  });

  it('adds the sources of the contracts and purchases Home shows, and none when it shows none', () => {
    const words = (also?: string[]) => renderToStaticMarkup(HomeFootLink({ data: data([row()]), also })).replace(/<[^>]+>/g, '').replace(/\u00a0/g, ' ');
    expect(words(['Filings: SEC', 'Contracts: USAspending'])).toMatch(/close · Filings: SEC · Contracts: USAspending · Research, not advice/);
    expect(words()).not.toMatch(/SEC|USAspending/);
  });

  it('names them only while Ones to watch is on Home', () => {
    const markup = renderToStaticMarkup(HomeFootLink({ data: data([row()]), also: ['Contracts: USAspending'] })).replace(/\u00a0/g, ' ');
    const [on, off] = markup.split('data-foot-without');
    expect(on).toContain('data-foot-with="setups" class="[body:not(:has([data-widget=setups]))_&amp;]:hidden"');
    expect(on).toContain('Contracts: USAspending');
    expect(off).toContain('="setups" class="[body:has([data-widget=setups])_&amp;]:hidden"');
    expect(off).not.toContain('USAspending');
    expect(off).toContain('Prices: ');
  });
});

describe("the S&P 500's move beside the book", () => {
  it('carries its own day once that session has closed, and none while it moves', () => {
    const market = { sp500ChangePct: 0.4, source: 'live' as const, days: { sp500: '2026-12-11' } };
    expect(indexMove(market, false)).toEqual({ pct: 0.4, sample: false, day: '2026-12-11' });
    expect(indexMove({ ...market, movingAt: { sp500: '2026-12-11T18:00:00Z' } }, false)).toEqual({ pct: 0.4, sample: false });
    expect(indexMove({ ...market, days: undefined }, false)).toEqual({ pct: 0.4, sample: false });
  });
});
