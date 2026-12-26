// @vitest-environment jsdom
/**
 * The seeded RBA and Fed rows (market_calendar_events, migration 119) carry their schedule page and the day it was
 * checked. That day has no time of day, so it is shown as "checked 7 Dec 2026", never as a clock time, and it never
 * stands as the calendar's "latest read".
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isScheduleCheckDay, mapEventRow, readCalendarRows } from '@/lib/calendar-live';
import { publicCalendarSchema, toPublicEvent } from '@/lib/calendar-public';
import { SourceLink } from '@/components/SourceLink';

const RBA_ROW = {
  event_id: 'rba-minutes-2026-12-22',
  event_date: '2026-12-22',
  event_type: 'economic_release',
  title: 'RBA Board Minutes (11:30am Sydney)',
  description: 'Minutes of the 08 Dec 2026 Monetary Policy Board meeting.',
  importance: 'medium',
  source_name: 'RBA board meeting schedule',
  source_url: 'https://www.rba.gov.au/schedules-events/board-meeting-schedules.html',
  read_at: '2026-12-07T00:00:00+00:00',
};
const EARNINGS_ROW = {
  event_id: 'earnings-CCL-2026-12-18',
  event_date: '2026-12-18',
  event_type: 'earnings',
  ticker: 'CCL',
  title: 'CCL Earnings',
  importance: 'medium',
  source_name: 'Finnhub earnings and economic calendar',
  source_url: 'https://finnhub.io/docs/api/earnings-calendar',
  read_at: '2026-12-17T22:10:33.200Z',
};

/** A stand-in for the three reads: company_events, market_calendar_events and ipos. */
function client(tables: Record<string, unknown[]>): Pick<SupabaseClient, 'from'> {
  const query = (rows: unknown[]) => {
    const result = { data: rows, error: null };
    const chain: Record<string, unknown> = {};
    for (const step of ['select', 'gte', 'lte', 'order', 'limit', 'range']) chain[step] = () => chain;
    chain.then = (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve);
    return chain;
  };
  return { from: (table: string) => query(tables[table] ?? []) } as unknown as Pick<SupabaseClient, 'from'>;
}

afterEach(cleanup);

describe('a seeded macro row names its schedule, checked on a day', () => {
  it('maps a seeded RBA row as day-only and a company row as a real read', async () => {
    const read = await readCalendarRows(client({ company_events: [EARNINGS_ROW], market_calendar_events: [RBA_ROW] }), new Date('2026-12-18T02:30:00Z'));
    const rba = read.events.find((event) => event.id === RBA_ROW.event_id)!;
    const ccl = read.events.find((event) => event.id === EARNINGS_ROW.event_id)!;
    expect(rba.source).toEqual({ name: 'RBA board meeting schedule', url: RBA_ROW.source_url, readAt: RBA_ROW.read_at, dayOnly: true });
    expect(ccl.source?.dayOnly).toBeUndefined();
    expect(read.updatedAt).toBe('2026-12-17T22:10:33.200Z');
  });

  it('never counts a schedule check day as the latest read', async () => {
    const read = await readCalendarRows(client({ market_calendar_events: [RBA_ROW] }), new Date('2026-12-18T02:30:00Z'));
    expect(read.events[0].source?.dayOnly).toBe(true);
    expect(read.updatedAt).toBeNull();
  });

  it('counts a market_calendar_events row with a real timed read for freshness', async () => {
    const timed = { ...RBA_ROW, event_id: 'cpi-au-2026-12-22', title: 'Australian CPI', read_at: '2026-12-17T23:05:00Z' };
    const read = await readCalendarRows(client({ market_calendar_events: [timed, RBA_ROW] }), new Date('2026-12-18T02:30:00Z'));
    const cpi = read.events.find((event) => event.id === timed.event_id)!;
    expect(cpi.source?.dayOnly).toBeUndefined();
    expect(read.updatedAt).toBe('2026-12-17T23:05:00.000Z');
  });

  it('marks only a seeded schedule row read at midnight UTC as a check day', () => {
    expect(isScheduleCheckDay(RBA_ROW)).toBe(true);
    expect(isScheduleCheckDay({ event_id: 'fomc-decision-2027-01-27', read_at: '2026-12-07T00:00:00Z' })).toBe(true);
    // A seeded row the worker ever reads at a real time is a real read.
    expect(isScheduleCheckDay({ ...RBA_ROW, read_at: '2026-12-07T04:12:09Z' })).toBe(false);
    // Any other row read at midnight UTC is still a real read.
    expect(isScheduleCheckDay({ event_id: 'earnings-CCL-2026-12-18', read_at: '2026-12-18T00:00:00Z' })).toBe(false);
    expect(isScheduleCheckDay({ event_id: 'rba-minutes-later', read_at: '2026-12-07T00:00:00Z' })).toBe(false);
    expect(isScheduleCheckDay({ ...RBA_ROW, read_at: null })).toBe(false);
  });

  it('leaves a row from before migration 119 without a source', () => {
    const bare = { ...RBA_ROW, source_name: null, source_url: null, read_at: null };
    expect(mapEventRow(bare)?.source).toBeUndefined();
  });

  it('keeps the day-only mark on the way to Solo', () => {
    const event = mapEventRow(RBA_ROW)!;
    const served = { ok: true, updatedAt: null, events: [toPublicEvent(event)] };
    const parsed = publicCalendarSchema.parse(JSON.parse(JSON.stringify(served)));
    expect(parsed.events[0].source).toEqual({ name: 'RBA board meeting schedule', url: RBA_ROW.source_url, readAt: RBA_ROW.read_at, dayOnly: true });
    const earnings = toPublicEvent(mapEventRow(EARNINGS_ROW)!);
    expect(earnings.source && 'dayOnly' in earnings.source).toBe(false);
  });

  it('shows the check day with no clock time, and a real read with its time', () => {
    const { container } = render(<SourceLink name="RBA board meeting schedule" href={RBA_ROW.source_url} readAt={RBA_ROW.read_at} readDay />);
    expect(container.textContent).toContain('checked 7 Dec 2026');
    expect(container.textContent).not.toMatch(/\d(am|pm)|\d:\d\d/i);
    cleanup();
    const real = render(<SourceLink name="Finnhub" href={EARNINGS_ROW.source_url} readAt={EARNINGS_ROW.read_at} />);
    expect(real.container.textContent).toMatch(/read .*\d:\d\d/);
  });
});
