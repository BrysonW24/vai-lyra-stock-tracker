import { describe, expect, it } from 'vitest';
import type { CalendarEvent } from '@/lib/calendar';
import { nextRows, pastLimit } from '@/lib/next-rows';
import type { IndexSeries } from '@/lib/portfolio-frame';
import { needsALook, type LookInput } from '@/lib/portfolio-look';
import type { PortfolioHolding } from '@/types/scanner';

const NOW = new Date('2026-12-24T00:00:00Z');
const held = (symbol: string, weight: number, patch: Partial<PortfolioHolding> = {}): PortfolioHolding =>
  ({
    symbol, quantity: 10, averagePrice: 100, currentPrice: 100, marketValue: weight * 100, unrealisedPnl: 0, unrealisedPnlPercent: 0, portfolioWeight: weight,
    currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', purchaseDate: '2024-03-01', riskState: 'neutral', priceAsOf: '2026-12-23T21:00:00Z', scanned: true, ...patch,
  }) as PortfolioHolding;
/** A holding this far below the 1,000 paid for it. */
const fallen = (percent: number) => ({ marketValue: 1000 - percent * 10, unrealisedPnl: -percent * 10, unrealisedPnlPercent: -percent });
const month = (from: number, to: number): IndexSeries => ({ dates: ['2026-11-20', '2026-11-23', '2026-12-08', '2026-12-23'], closes: [from, from, (from + to) / 2, to] });
const flat = month(100, 100);
const results = (ticker: string, date: string): CalendarEvent => ({ id: `${ticker}-${date}`, date, type: 'earnings', ticker, title: 'Results', importance: 'high' });
const book = [held('CBA.AX', 20), held('BHP.AX', 20), held('NVDA', 20), held('CSL.AX', 20), held('WES.AX', 20)];
/** One market, so every limit can be checked. */
const asx = book.map((row) => (row.symbol === 'NVDA' ? held('TLS.AX', 20) : row));
const steady = Object.fromEntries(asx.map((row) => [row.symbol, flat]));
const look = (patch: Partial<LookInput> = {}) =>
  needsALook({
    holdings: book,
    closes: Object.fromEntries(book.map((row) => [row.symbol, flat])),
    indices: { AUD: month(1000, 1010), USD: month(1000, 990) },
    calendar: { events: [results('ZZZ', '2026-12-30')], calendarSource: 'live' },
    reader: { place: 'account', mode: 'supabase', signals: [], maxPositionPct: 25 },
    now: NOW,
    ...patch,
  })!;
const said = (card: ReturnType<typeof look>) => card.rows.map((row) => `${row.text} | ${row.detail}`);

describe('needs a look', () => {
  it('says a fall over a month beside the holding’s own index', () => {
    const closes = { ...Object.fromEntries(book.map((row) => [row.symbol, flat])), 'BHP.AX': month(100, 92), NVDA: month(100, 90) };
    const card = look({ closes });
    expect(said(card)).toEqual(['NVDA is down 10.0% over a month | The S&P 500 fell 1.0%, to Wed 23 Dec', 'BHP.AX is down 8.0% over a month | The ASX 200 rose 1.0%, to Wed 23 Dec']);
    expect(card.rows[0]).toMatchObject({ symbol: 'NVDA', kind: 'down' });
    expect(card.quiet).toBeNull();
    expect(card.notes).toEqual(["The month's prices: Yahoo Finance."]);
  });

  it('gives the day in place of an index that was not read or does not reach it', () => {
    const closes = { ...Object.fromEntries(book.map((row) => [row.symbol, flat])), 'BHP.AX': month(100, 92) };
    const old: IndexSeries = { dates: ['2026-11-20', '2026-12-22'], closes: [1000, 1010] };
    for (const indices of [null, { AUD: old, USD: null }]) expect(look({ closes, indices }).rows[0]!.detail).toBe('To Wed 23 Dec');
  });

  it('leaves out a small fall, and one from before the holding was bought', () => {
    const closes = { ...Object.fromEntries(book.map((row) => [row.symbol, flat])), 'BHP.AX': month(100, 96), NVDA: month(100, 80) };
    expect(look({ closes, holdings: book.map((row) => (row.symbol === 'NVDA' ? { ...row, purchaseDate: '2026-12-08' } : row)) }).rows).toEqual([]);
  });

  it('says a limit and a results date in Home’s own words', () => {
    const holdings = [held('CBA.AX', 38), held('BHP.AX', 22), held('NVDA', 20), held('CSL.AX', 20)];
    const calendar = { events: [results('NVDA', '2026-12-30')], calendarSource: 'live' as const };
    const reader = { place: 'account' as const, mode: 'supabase' as const, signals: [], maxPositionPct: 25 };
    const card = look({ holdings, calendar, reader });
    expect(said(card)[0]).toContain('CBA.AX is 38% of your portfolio');
    expect(said(card)[1]).toContain('NVDA reports in 6 days');
    const onHome = { ...reader, ...calendar, holdings, watchlist: [], watchedSymbols: [], now: NOW };
    // A limit passed has a card of its own there, in the same words.
    const home = [...pastLimit(onHome).map(({ symbol, said: share }) => `${symbol} is ${share}% of your portfolio`), ...nextRows(onHome).rows.map((row) => row.text)];
    expect(home).toEqual(expect.arrayContaining(card.rows.map((row) => row.text)));
  });

  it('says a limit is theirs only when they set it; with none set, the largest holding is named and by how much', () => {
    const holdings = [held('CBA.AX', 38), held('BHP.AX', 24), held('TLS.AX', 19), held('CSL.AX', 19)];
    const closes = Object.fromEntries(holdings.map((row) => [row.symbol, flat]));
    const sized = (maxPositionPct: number | null, rows = holdings) =>
      look({ holdings: rows, closes, reader: { place: 'account', mode: 'supabase', signals: [], maxPositionPct } }).rows.map((row) => `${row.text} | ${row.detail}`);
    // 3,800 against 2,400. BHP.AX is over Lyra's own line too, and is not the largest.
    expect(sized(null)).toEqual(['CBA.AX is 38% of your portfolio | Your largest holding by A$1,400']);
    expect(sized(null).join()).not.toMatch(/limit|20%/);
    expect(sized(22)).toEqual([expect.stringMatching(/^CBA\.AX is 38% .*Above your limit of 22% in one name/), expect.stringMatching(/^BHP\.AX is 24% .*Above your limit of 22% in one name/)]);
    const level = [held('CBA.AX', 38), held('BHP.AX', 38), held('TLS.AX', 12), held('CSL.AX', 12)];
    expect(sized(null, level)).toEqual(['CBA.AX is 38% of your portfolio | One of your largest holdings, level with BHP.AX']);
    // One with no price has no size to compare, wherever it sits in the list.
    const noPrice = held('TLS.AX', Number.NaN, { marketValue: Number.NaN });
    const [a, b] = [held('CBA.AX', 60), held('BHP.AX', 40)];
    for (const list of [[a, noPrice, b], [noPrice, a, b]]) expect(sized(null, list)).toEqual(['CBA.AX is 60% of your portfolio | Your largest holding by A$2,000']);
    expect(sized(null, [held('CBA.AX', 100), noPrice])).toEqual([]);
  });

  it('names limits it could not read, uses none in their place, and never says all is quiet', () => {
    const reader = { place: 'account' as const, mode: 'supabase' as const, signals: [], limitsUnread: true };
    const holdings = [held('CBA.AX', 38, fallen(60)), held('BHP.AX', 22), held('TLS.AX', 20), held('CSL.AX', 20)];
    const card = look({ holdings, closes: Object.fromEntries(holdings.map((row) => [row.symbol, flat])), reader });
    expect(card).toEqual({ rows: [], quiet: null, notes: ['Your limits could not be read.'] });
    // The same holdings with the limits read, and none saved: Lyra's own are used.
    expect(look({ holdings, closes: Object.fromEntries(holdings.map((row) => [row.symbol, flat])), reader: { ...reader, limitsUnread: false } }).rows.map((row) => row.key.split(':')[0])).toEqual(['loss', 'size']);
  });

  it('gives a holding past its loss line one row, not two', () => {
    const holdings = book.map((row) => (row.symbol === 'BHP.AX' ? { ...row, ...fallen(20) } : row));
    const card = look({ holdings, closes: { ...Object.fromEntries(book.map((row) => [row.symbol, flat])), 'BHP.AX': month(100, 80) } });
    expect(card.rows.map((row) => row.key.split(':')[0])).toEqual(['loss']);
  });

  it('counts what does not fit', () => {
    const card = look({ holdings: asx, closes: Object.fromEntries(asx.map((row) => [row.symbol, month(100, 90)])) });
    expect(card.rows).toHaveLength(4);
    expect(card.notes).toEqual(["The month's prices: Yahoo Finance.", '1 more like this.']);
  });

  it('says all is quiet only when everything was read', () => {
    expect(look({ holdings: asx, closes: steady })).toEqual({ rows: [], quiet: 'No holding is past a limit, down 5% over a month or reporting this week.', notes: [] });
    expect(look({ holdings: asx, closes: steady, calendar: undefined })).toEqual({ rows: [], quiet: 'No holding is past a limit or down 5% over a month.', notes: [] });
    expect(look({ holdings: asx, closes: null })).toEqual({ rows: [], quiet: null, notes: ["The month's prices could not be read."] });
    expect(look({ holdings: asx, closes: { ...steady, 'TLS.AX': null } })).toMatchObject({ quiet: null, notes: ["Some of the month's prices could not be read."] });
    expect(look({ holdings: asx, closes: steady, calendar: { events: [], calendarSource: 'live' } })).toMatchObject({ quiet: null, notes: ['Results dates could not be read.'] });
  });

  it.each([
    ['has no price', { currentPrice: Number.NaN, marketValue: Number.NaN, unrealisedPnlPercent: Number.NaN, portfolioWeight: Number.NaN }],
    ['has an unclear share count after a split', { splitUnclear: true }],
    ['has a split history that could not be read', { splitCheck: 'failed' as const }],
  ])('never says all is quiet when a holding %s, and names it', (_, patch) => {
    const holdings = [held('CBA.AX', 50), held('BHP.AX', 50, patch as Partial<PortfolioHolding>)];
    const card = look({ holdings, closes: { 'CBA.AX': flat, 'BHP.AX': month(100, 80) } });
    expect(card.quiet).toBeNull();
    expect([...card.rows.map((row) => row.text), ...card.notes].join(' ')).toContain('BHP.AX');
  });

  it('checks sizes across two currencies at the day’s rate, and says so where there is none', () => {
    const reader = { place: 'account' as const, mode: 'supabase' as const, signals: [], maxPositionPct: 25 as number | null, baseCurrency: 'AUD' };
    // Two Australian dollars to one US dollar. In one money: 2,000 each, and NVDA 4,000 of 12,000.
    const fx = { asOf: '24 Dec', usdPer: { AUD: 0.5 } };
    expect(look({ reader })).toMatchObject({ rows: [], quiet: 'No holding is past the loss line, down 5% over a month or reporting this week.', notes: ['Size not checked: two currencies.'] });
    expect(said(look({ reader: { ...reader, fx } }))).toEqual([expect.stringMatching(/^NVDA is 33% of your portfolio \| Above your limit of 25% in one name.* · rate 24 Dec$/)]);
    expect(look({ reader: { ...reader, fx, maxPositionPct: 40 } })).toMatchObject({ rows: [], quiet: expect.stringContaining('No holding is past a limit'), notes: ['Size checked at the exchange rate of 24 Dec.'] });
    expect(look({ reader: { ...reader, fx: { ...fx, asOf: 'read 10 Dec' }, maxPositionPct: 40 } }).notes).toEqual(['Size checked at the exchange rate read 10 Dec.']);
    expect(said(look({ reader: { ...reader, fx, maxPositionPct: null } }))).toEqual(['NVDA is 33% of your portfolio | Your largest holding by A$2,000 · rate 24 Dec']);
  });

  it('a holding too new to have a month behind it is not a gap', () => {
    const holdings = asx.map((row) => (row.symbol === 'TLS.AX' ? { ...row, purchaseDate: '2026-12-23' } : row));
    expect(look({ holdings, closes: steady })).toMatchObject({ quiet: expect.stringContaining('No holding is past a limit'), notes: [] });
  });

  it('holds one holding to a limit they set and to no other, and draws nothing with none', () => {
    const one = (maxPositionPct: number | null) =>
      look({ holdings: [held('CBA.AX', 100)], closes: { 'CBA.AX': flat }, reader: { place: 'account', mode: 'supabase', signals: [], maxPositionPct } });
    expect(said(one(25))).toEqual([expect.stringMatching(/^CBA\.AX is 100% .*Above your limit of 25% in one name/)]);
    expect(one(25).quiet).toBeNull();
    expect(one(null).rows).toEqual([]);
    expect(one(null).quiet).toContain('No holding is past a limit');
    expect(needsALook({ holdings: [], closes: null, indices: null, reader: { place: 'account', mode: 'supabase', signals: [] } })).toBeNull();
  });
});
