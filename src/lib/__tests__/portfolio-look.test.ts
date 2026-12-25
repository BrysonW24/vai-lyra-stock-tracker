import { describe, expect, it } from 'vitest';
import type { CalendarEvent } from '@/lib/calendar';
import { nextRows } from '@/lib/next-rows';
import type { IndexSeries } from '@/lib/portfolio-frame';
import { needsALook, type LookInput } from '@/lib/portfolio-look';
import type { PortfolioHolding } from '@/types/scanner';

const NOW = new Date('2026-12-24T00:00:00Z');
const held = (symbol: string, weight: number, patch: Partial<PortfolioHolding> = {}): PortfolioHolding =>
  ({
    symbol, quantity: 10, averagePrice: 100, currentPrice: 100, marketValue: weight * 100, unrealisedPnl: 0, unrealisedPnlPercent: 0, portfolioWeight: weight,
    currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', purchaseDate: '2024-03-01', riskState: 'neutral', priceAsOf: '2026-12-23T21:00:00Z', scanned: true, ...patch,
  }) as PortfolioHolding;
const month = (from: number, to: number): IndexSeries => ({ dates: ['2026-11-20', '2026-11-23', '2026-12-08', '2026-12-23'], closes: [from, from, (from + to) / 2, to] });
const flat = month(100, 100);
const results = (ticker: string, date: string): CalendarEvent => ({ id: `${ticker}-${date}`, date, type: 'earnings', ticker, title: 'Results', importance: 'high' });
const book = [held('CBA.AX', 20), held('BHP.AX', 20), held('NVDA', 20), held('CSL.AX', 20), held('WES.AX', 20)];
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
    expect(said(card)).toEqual(['NVDA is down 10.0% over a month | The S&P 500 fell 1.0%', 'BHP.AX is down 8.0% over a month | The ASX 200 rose 1.0%']);
    expect(card.rows[0]).toMatchObject({ symbol: 'NVDA', kind: 'down' });
    expect(card.quiet).toBeNull();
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
    const home = nextRows({ ...reader, ...calendar, holdings, watchlist: [], watchedSymbols: [], now: NOW }).rows.map((row) => row.text);
    expect(home).toEqual(expect.arrayContaining(card.rows.map((row) => row.text)));
  });

  it('gives a holding past its loss line one row, not two', () => {
    const holdings = book.map((row) => (row.symbol === 'BHP.AX' ? { ...row, unrealisedPnlPercent: -20 } : row));
    const card = look({ holdings, closes: { ...Object.fromEntries(book.map((row) => [row.symbol, flat])), 'BHP.AX': month(100, 80) } });
    expect(card.rows.map((row) => row.key.split(':')[0])).toEqual(['loss']);
  });

  it('counts what does not fit', () => {
    const card = look({ closes: Object.fromEntries(book.map((row) => [row.symbol, month(100, 90)])) });
    expect(card.rows).toHaveLength(4);
    expect(card.notes).toEqual(['1 more like this.']);
  });

  it('says all is quiet only when everything was read', () => {
    expect(look()).toEqual({ rows: [], quiet: 'No holding is past a limit, down 5% over a month or reporting this week.', notes: [] });
    expect(look({ calendar: undefined })).toEqual({ rows: [], quiet: 'No holding is past a limit or down 5% over a month.', notes: [] });
    expect(look({ closes: null })).toEqual({ rows: [], quiet: null, notes: ["The month's prices could not be read."] });
    expect(look({ closes: { ...Object.fromEntries(book.map((row) => [row.symbol, flat])), NVDA: null } })).toMatchObject({ quiet: null, notes: ["Some of the month's prices could not be read."] });
    expect(look({ calendar: { events: [], calendarSource: 'live' } })).toMatchObject({ quiet: null, notes: ['Results dates could not be read.'] });
  });

  it('never calls one holding too large, and draws nothing with none', () => {
    expect(look({ holdings: [held('CBA.AX', 100)] }).rows).toEqual([]);
    expect(needsALook({ holdings: [], closes: null, indices: null, reader: { place: 'account', mode: 'supabase', signals: [] } })).toBeNull();
  });
});
