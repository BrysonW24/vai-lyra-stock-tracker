import { describe, it, expect } from 'vitest';
import { buildTodayLines, reachedFacts, reportNextActions, reportPortfolioActions, type TodayInput } from '@/lib/today';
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
  it('counts a name Lyra cannot place (VOD.L) as a currency of its own, not as dollars', () => {
    const mixed = input();
    mixed.holdings[0] = { ...mixed.holdings[0], symbol: 'NVDA', currency: undefined };
    mixed.holdings[1] = { ...mixed.holdings[1], symbol: 'VOD.L', currency: undefined };
    expect(line(mixed, 'needs').note ?? '').toContain('Size not checked: two currencies');
    mixed.holdings[1] = { ...mixed.holdings[1], symbol: 'AMD', currency: undefined };
    expect(line(mixed, 'needs').note ?? '').not.toContain('two currencies');
  });

  it('uses the same dated conversion and included holding count as the book total', () => {
    const mixed = input();
    mixed.holdings[1] = { ...mixed.holdings[1], currency: 'AUD' };
    mixed.baseCurrency = 'USD';
    mixed.fx = fxFromAudUsd(0.5, '10 Dec');
    const book = bookTotals(mixed.holdings, 'USD', 0, mixed.fx);
    expect(book.value).toBe(150);
    const changed = line(mixed, 'changed');
    expect(changed.text).toContain('US$150.00 in 2 holdings');
    expect(changed.note).toContain('10 Dec');
  });

  it('says nothing needs you when that is true', () => {
    expect(line(input(), 'needs').text).toBe('Nothing needs you today.');
    expect(line(input(), 'changed').text).toContain('1 up, 1 down. Largest move: NVDA -2.3%.');
  });

  it('leaves a name whose move is not known out of the count and the largest move', () => {
    const unread = input();
    unread.signals = [signal('NVDA', 100, Number.NaN), signal('AMD', 100, 0.5)];
    expect(line(unread, 'changed').text).toContain('1 up, 0 down. Largest move: AMD +0.5%.');
    unread.signals = [signal('NVDA', 100, Number.NaN), signal('AMD', 100, Number.NaN)];
    expect(line(unread, 'changed').text).toContain('No day change is available for these names.');
  });

  it("counts an account's holding outside the scan from the quote that priced it, while that quote is recent", () => {
    const account = input();
    account.mode = 'supabase';
    const outside = (priceAsOf: string) => ({ ...account.holdings[0], symbol: 'VOO', scanned: false, dayChangePct: 3.1, priceAsOf });
    account.holdings = [outside('2026-12-05T05:00:00Z'), account.holdings[1]];
    expect(line(account, 'changed').text).toContain('Largest move: VOO +3.1%.');
    account.holdings = [outside('2026-11-20T05:00:00Z'), account.holdings[1]];
    expect(line(account, 'changed').text).toContain('Largest move: AMD +0.5%.');
  });

  it('gives the day of the exchange rate behind a size across two currencies', () => {
    const mixed = input();
    mixed.holdings[0] = { ...mixed.holdings[0], currency: 'AUD' };
    const text = (fx: TodayInput['fx']) => { const needs = line({ ...mixed, fx, maxPositionPct: 1 }, 'needs'); return [needs.text, ...(needs.more ?? [])].join(' '); };
    expect(text({ asOf: '24 Dec', usdPer: { AUD: 0.65 } })).toMatch(/of your holdings, above your 1% limit, at the exchange rate of 24 Dec\./);
    expect(text(null)).not.toContain('exchange rate');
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
    expect(needs.note).toContain('older than');
  });

  it('reports a level the reader set and a loss line, without advising', () => {
    const checked = input({ bought: 120, level: 120 });
    checked.watchlist[0].levelUnchecked = false;
    const needs = line(checked, 'needs');
    const said = [needs.text, ...(needs.more ?? [])].join(' ');
    expect(said).toContain('level you set');
    expect(said).toContain('loss line');
    expect(said).not.toMatch(ADVICE);
  });

  it('does not compare an unchecked Solo level or count it as a reached alert', () => {
    const unchecked = input({ level: 1000 });
    expect(unchecked.watchlist[0].levelUnchecked).toBe(true);
    expect(reachedFacts(unchecked)).toEqual([]);
    expect(line(unchecked, 'levels').text).toBe('No dated, split-checked price level can be compared.');
    expect(line(unchecked, 'needs').text).toBe('Nothing reached in the figures Lyra has.');
    expect(line(unchecked, 'needs').note).toContain('share splits');
  });

  it('uses a dated Solo quote for a held name outside the scan and does not count old moves', () => {
    const quote = { NVDA: { price: 102, currency: 'USD', changePercent: 1.7, asOf: '2026-12-06T20:00:00Z' } };
    const own = { ...input(), signals: [], quotes: quote };
    own.holdings = buildLocalPortfolioHoldings([{ symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 }] as never, [], quote);
    expect(line(own, 'changed').text).toContain('NVDA +1.7%');
    expect(line(own, 'changed').note).toContain('Prices to 7 Dec');
    expect(line(own, 'market').text).toBe('No market scan is available right now.');
    own.quotes = { NVDA: { ...quote.NVDA, asOf: '2026-11-01T20:00:00Z' } };
    expect(line(own, 'changed').text).toContain('No day change is available');
  });

  it('names the next relevant event with its date and bounds scan coverage', () => {
    const own = input();
    own.calendarSource = 'live';
    own.events = [
      { id: 'x', ticker: 'NVDA', title: 'Earnings', date: '2026-12-07', type: 'earnings', importance: 'high' },
      { id: 'y', ticker: 'OTHER', title: 'Other earnings', date: '2026-12-07', type: 'earnings', importance: 'high' },
    ];
    expect(line(own, 'ahead').text).toBe('7 Dec: NVDA: Earnings');
    expect(line(own, 'market').text).toContain('2 names');
    expect(line(own, 'market').note).toContain('not the whole market');
  });

  it('reports the closest dated comparable gap, and never treats an old price as reached', () => {
    const own = input({ level: 95 });
    own.watchlist[0].levelUnchecked = false;
    expect(line(own, 'levels').text).toContain('5.3% above your US$95.00 level');
    expect(line(own, 'levels').note).toContain('Price session');
    own.watchlist[0].currentPrice = 90;
    own.watchlist[0].priceAsOf = '2026-11-01T05:00:00Z';
    expect(line(own, 'levels').text).toBe('No dated, split-checked price level can be compared.');
    expect(reachedFacts(own)).toEqual([]);
  });

  it('never shows the sample calendar against a real book', () => {
    expect(line(input(), 'ahead').text).toBe('This setup has no event calendar.');
  });

  it('draws the overseas line only when there is something to say', () => {
    expect(buildTodayLines(input()).map((l) => l.id)).toEqual(['market', 'changed', 'levels', 'ahead', 'needs']);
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
