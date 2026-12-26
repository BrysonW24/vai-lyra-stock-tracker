/** With 650 companies covered, the messages and the calendar still read every one of them, holdings at the end of the alphabet included. */
import { describe, expect, it } from 'vitest';
import { readCalendarRows } from '@/lib/calendar-live';
import { fakeSupabase, type Row } from '@/lib/notifications/__tests__/fake-supabase';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { companyInputs, recentScan } from '../read-sources';

const MS = Date.parse('2026-12-21T21:00:00Z'); // 8am Tuesday 22 December in Sydney
const LATEST = '2026-12-21T20:30:00+00:00';
const BEFORE = '2026-12-18T20:30:00+00:00';
// Stored last name first, so a read that stops early or trusts the stored order is caught.
const NAMES = Array.from({ length: 650 }, (_, i) => `N${String(i).padStart(3, '0')}`);
const STORED = [...NAMES].reverse();

const tickers = STORED.map((symbol) => ({ symbol, company_name: `${symbol} Inc`, industry: 'Software', is_active: true }));
const signals = [LATEST, BEFORE].flatMap((candle_time) => STORED.map((symbol) => ({ id: `${symbol}-${candle_time}`, symbol, candle_time, timeframe: '1h', signal_status: 'no_setup', signal_score: 50, raw_payload: { close: 10 } })));
/** Two dates a company inside the next two weeks: 1,300 rows, more than one answer holds. */
const results = ['2026-12-23', '2026-12-30'].flatMap((event_date) =>
  STORED.map((ticker) => ({ event_id: `earn-${ticker}-${event_date}`, event_date, event_type: 'earnings', ticker, symbol: null, title: `${ticker} Earnings`, importance: 'medium', source_name: 'Finnhub earnings and economic calendar', read_at: '2026-12-21T10:00:00Z' })),
);

/** The same database, with every page of one table after the first refused. */
function secondPageFails(table: string, tables: Record<string, Row[]>) {
  const whole = fakeSupabase(tables);
  return {
    from: (name: string) => {
      const query = whole.from(name);
      if (name !== table) return query;
      const range = query.range.bind(query);
      query.range = ((from: number, to: number) => (from === 0 ? range(from, to) : Promise.resolve({ data: null, error: { message: 'timed out' } }))) as never;
      return query;
    },
  } as unknown as SupabaseLike;
}
const db = (tables: Record<string, Row[]>) => fakeSupabase(tables) as unknown as SupabaseLike;

describe('650 companies', () => {
  it('names every company, and gives its soonest results date', async () => {
    const read = await companyInputs(db({ stock_tickers: tickers, company_events: results }), MS);
    expect(read.companies.map((c) => c.symbol)).toEqual(NAMES);
    expect(read.earningsUnread).toBe(false);
    expect(read.earnings).toHaveLength(1300);
    // The reads keep one date a company, the last they see.
    const kept = new Map(read.earnings.map((e) => [e.symbol, e.date]));
    expect([kept.size, ...new Set(kept.values())]).toEqual([650, '2026-12-23']);
  });

  it('reads every name in the last scan and in the close before it', async () => {
    const { scans, prior } = await recentScan(db({ stock_signals: signals }), MS);
    expect(scans.map((s) => s.symbol)).toEqual(NAMES);
    expect(new Set(scans.map((s) => s.candle_time))).toEqual(new Set([LATEST]));
    expect(prior.map((s) => s.symbol)).toEqual(NAMES);
    expect(new Set(prior.map((s) => s.candle_time))).toEqual(new Set([BEFORE]));
  });

  it('puts every date on the calendar', async () => {
    const read = await readCalendarRows(db({ company_events: results, market_calendar_events: [], ipos: [] }) as never, new Date(MS));
    expect(read.unavailable).toBeFalsy();
    expect(read.events).toHaveLength(1300);
    expect(read.events.filter((e) => e.ticker === 'N649').map((e) => e.date)).toEqual(['2026-12-23', '2026-12-30']);
    expect(read.events.at(-1)!.date).toBe('2026-12-30');
  });

  it('says the dates are unread when a later page fails, and never shows part of them as all of them', async () => {
    const broken = secondPageFails('company_events', { stock_tickers: tickers, company_events: results, market_calendar_events: [], ipos: [] });
    expect(await companyInputs(broken, MS)).toMatchObject({ earnings: [], earningsUnread: true });
    expect(await readCalendarRows(broken as never, new Date(MS))).toMatchObject({ events: [], unavailable: true });
  });
});
