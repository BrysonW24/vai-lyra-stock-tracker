/**
 * The one idea the goal card on Home ends with (review fix list row 17): the first of Ones to watch that can be
 * tried with pretend money, with only stored facts beside it.
 */
import { describe, expect, it } from 'vitest';
import type { CalendarEvent } from '@/lib/calendar';
import { demoDashboardData } from '@/lib/demo-data';
import { goalIdea, ideaCount, ideaCountFrom, ideaResults } from '@/lib/goal-next-idea';
import type { SignalRow } from '@/types/scanner';

const base = demoDashboardData.signals[0]!;
const strong = (symbol: string, extra: Partial<SignalRow> = {}): SignalRow => ({
  ...base, volumeRatio: 2, distanceFromLow: 30, priceVsSma50: -4, scoredOn: 'daily', scoredDay: '2026-12-24', priceDay: '2026-12-24', priceFinal: true, sample: false, close: 118.4, symbol, score: 90, status: 'strong_setup', ...extra,
});
const results = (ticker: string, date: string, type: CalendarEvent['type'] = 'earnings'): CalendarEvent => ({ id: `${ticker}-${date}`, date, type, ticker, title: 'Results', importance: 'high' });
const counted = { state: 'counted' as const, measured: 58, rose: 41, median: 2, mean: 3, newest: '2026-12-01' };
const pick = (extra: Partial<Parameters<typeof goalIdea>[0]> = {}) =>
  goalIdea({ data: { mode: 'supabase', unavailable: false, signals: [strong('LOW', { score: 80 }), strong('TOP')], watchlist: [], portfolio: [] }, sourced: {}, history: counted, events: null, today: '2026-12-25', now: new Date('2026-12-25T02:00:00Z'), ...extra });

describe('the count beside the idea', () => {
  it('is put into words only when past setups were really counted', () => {
    expect(ideaCount(counted)).toBe('41 of 58 strong setups rose above costs in 20 trading days');
    expect(ideaCount({ ...counted, measured: 1200, rose: 1001 })).toBe('1,001 of 1,200 strong setups rose above costs in 20 trading days');
    expect(ideaCount({ ...counted, measured: 1, rose: 1 })).toBe('1 of 1 strong setup rose above costs in 20 trading days');
    for (const state of ['none', 'unread', 'not_kept', 'not_counted'] as const) expect(ideaCount({ state })).toBeNull();
    expect(ideaCount(undefined)).toBeNull();
  });
});

describe('where the count is from', () => {
  it('names the prices and the newest setup, says when that day is not known, and is absent with no count', () => {
    expect(ideaCountFrom(counted)).toBe('Counted on Yahoo Finance prices, newest setup 1 Dec 2026');
    expect(ideaCountFrom({ ...counted, newest: null })).toBe('Counted on Yahoo Finance prices, newest day not known');
    expect(ideaCountFrom({ state: 'unread' })).toBeUndefined();
    expect(ideaCountFrom(undefined)).toBeUndefined();
  });
});

describe('the next results day', () => {
  it('is the name’s own next results on or after today, and nothing else', () => {
    const events = [results('TOP', '2026-12-20'), results('TOP', '2027-02-24'), results('TOP', '2027-01-27'), results('LOW', '2026-12-26'), results('TOP', '2026-12-28', 'conference')];
    expect(ideaResults(events, 'TOP', '2026-12-25')).toBe('Results 27 Jan 2027');
    expect(ideaResults(events, 'TOP', '2027-01-27')).toBe('Results 27 Jan 2027');
    expect(ideaResults(events, 'NONE', '2026-12-25')).toBeNull();
    expect(ideaResults(null, 'TOP', '2026-12-25')).toBeNull();
  });
});

describe('the idea', () => {
  it('is the first of Ones to watch, with its sourced reason first, its count and its results day', () => {
    const idea = pick({ sourced: { TOP: [{ short: 'Army contract, US$48m', long: 'Army contract worth US$48m' }] }, events: [results('TOP', '2027-01-27')] })!;
    expect(idea.signal.symbol).toBe('TOP');
    expect(idea.reasons.map((reason) => reason.short)).toEqual(['Army contract, US$48m', 'Volume 2x usual']);
    expect(idea.count).toBe('41 of 58 strong setups rose above costs in 20 trading days');
    expect(idea.results).toBe('Results 27 Jan 2027');
  });

  it('leaves out a line with no stored fact behind it', () => {
    expect(pick({ history: { state: 'unread' } })).toMatchObject({ count: null, results: null });
  });

  it('never names a share the reader already holds or watches', () => {
    const data = { mode: 'supabase' as const, unavailable: false, signals: [strong('TOP'), strong('LOW', { score: 80 })], watchlist: [{ symbol: 'TOP' }], portfolio: [] } as unknown as Parameters<typeof goalIdea>[0]['data'];
    expect(pick({ data })?.signal.symbol).toBe('LOW');
  });

  it('skips a name that cannot be tried with pretend money: no price, or a market practice money is not kept in', () => {
    const signals = [strong('TOP', { close: Number.NaN }), strong('MID.L', { score: 85 }), strong('LOW', { score: 80 })];
    expect(pick({ data: { mode: 'supabase', unavailable: false, signals, watchlist: [], portfolio: [] } })?.signal.symbol).toBe('LOW');
  });

  it('passes over a name being tried with pretend money, and one the reader muted', () => {
    expect(pick({ trying: ['TOP'] })?.signal.symbol).toBe('LOW');
    expect(pick({ muted: (symbol) => symbol === 'TOP' })?.signal.symbol).toBe('LOW');
    expect(pick({ trying: ['TOP'], muted: (symbol) => symbol === 'LOW' })).toBeNull();
  });

  it('passes over a name whose price is older than the last finished session, since that trade would be refused', () => {
    const signals = [strong('TOP', { priceDay: '2026-12-23' }), strong('LOW', { score: 80 })];
    const data = { mode: 'supabase' as const, unavailable: false, signals, watchlist: [], portfolio: [] };
    expect(pick({ data })?.signal.symbol).toBe('LOW');
    expect(pick({ data: { ...data, signals: [signals[0]!] } })).toBeNull();
  });

  it('is nothing for the sample, for Solo, when the rows were not read, and on a day with no such name', () => {
    const signals = [strong('TOP')];
    expect(pick({ data: { mode: 'demo', unavailable: false, signals, watchlist: [], portfolio: [] } })).toBeNull();
    expect(pick({ data: { mode: 'solo', unavailable: false, signals, watchlist: [], portfolio: [] } })).toBeNull();
    expect(pick({ data: { mode: 'supabase', unavailable: true, signals, watchlist: [], portfolio: [] } })).toBeNull();
    expect(pick({ data: { mode: 'supabase', unavailable: false, signals: [strong('TOP', { status: 'watchlist_setup' })], watchlist: [], portfolio: [] } })).toBeNull();
  });
});
