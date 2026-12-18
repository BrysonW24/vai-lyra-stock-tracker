// @vitest-environment jsdom
/**
 * Dates are counted in calendar days, and a US date stays until New York's day has ended.
 * Seen on 0.526.0 (18 Dec): on Friday afternoon in Sydney, Monday's reports read "2 days" (floored
 * hours to local midnight), and Friday's US reports had already gone at Sydney midnight though it
 * was still Thursday night in New York. Every case uses an absolute UTC instant and an explicit zone.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CatalystCountdown, countdownWords } from '@/components/CatalystCountdown';
import { CalendarView } from '@/components/calendar/CalendarView';
import { marketDays, stillOnItsMarketDay, type CalendarEvent } from '@/lib/calendar';

const SYDNEY = 'Australia/Sydney';
// Fri 18 Dec 2026, 1:30pm in Sydney; still Thu 17 Dec, 9:30pm, in New York.
const FRIDAY_AFTERNOON_SYDNEY = '2026-12-18T02:30:00Z';
// Sat 19 Dec 2026, 11am in Sydney; still Fri 18 Dec, 7pm, in New York.
const SATURDAY_MORNING_SYDNEY = '2026-12-19T00:00:00Z';
// Sat 19 Dec 2026, 4:30pm in Sydney; Sat 19 Dec, 12:30am, in New York: Friday is over there too.
const SATURDAY_PAST_NEW_YORK_MIDNIGHT = '2026-12-19T05:30:00Z';

const earnings = (ticker: string, date: string): CalendarEvent => ({
  id: `earnings-${ticker}-${date}`, date, type: 'earnings', ticker, title: `${ticker} Earnings`, importance: 'high',
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function countdownAt(instant: string, events: CalendarEvent[]) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(instant));
  const { container } = render(<CatalystCountdown events={events} calendarSource="live" pageMode="supabase" zone={SYDNEY} />);
  return [...container.querySelectorAll('li')].map((row) => row.textContent ?? '');
}

describe('the countdown counts calendar days', () => {
  it('reads Friday to Monday as 3 days, with Today and Tomorrow before it, on a Friday afternoon in Sydney', () => {
    const rows = countdownAt(FRIDAY_AFTERNOON_SYDNEY, [earnings('AAA', '2026-12-18'), earnings('BBB', '2026-12-19'), earnings('CCC', '2026-12-21')]);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('AAA: AAA Earnings');
    expect(rows[0]).toMatch(/Today$/);
    expect(rows[1]).toContain('BBB: BBB Earnings');
    expect(rows[1]).toMatch(/Tomorrow$/);
    expect(rows[2]).toContain('CCC: CCC Earnings');
    expect(rows[2]).toMatch(/3 days$/);
  });

  it('keeps a Friday US report on Saturday morning in Sydney, as today in New York', () => {
    const rows = countdownAt(SATURDAY_MORNING_SYDNEY, [earnings('AAA', '2026-12-18'), earnings('CCC', '2026-12-21')]);
    expect(rows[0]).toContain('AAA: AAA Earnings');
    expect(rows[0]).toContain('Fri 18 Dec');
    expect(rows[0]).toMatch(/Today in New York$/);
    expect(rows[1]).toMatch(/2 days$/);
  });

  it('drops a Friday ASX report at Sydney midnight, its own market day', () => {
    const rows = countdownAt(SATURDAY_MORNING_SYDNEY, [earnings('XYZ.AX', '2026-12-18'), earnings('CCC', '2026-12-21')]);
    expect(rows.join(' ')).not.toContain('XYZ.AX');
  });

  it('drops the Friday US report once New York has reached Saturday', () => {
    const rows = countdownAt(SATURDAY_PAST_NEW_YORK_MIDNIGHT, [earnings('AAA', '2026-12-18'), earnings('CCC', '2026-12-21')]);
    expect(rows.join(' ')).not.toContain('AAA');
    expect(rows[0]).toMatch(/2 days$/);
  });

  it('counts a timed announcement under a day away in hours, and one further off in days', () => {
    const now = Date.parse(FRIDAY_AFTERNOON_SYDNEY);
    expect(countdownWords({ date: '2026-12-18', targetMs: now + 5 * 3_600_000, timed: true }, now, SYDNEY)).toBe('5 hrs');
    // Tue 22 Dec, 11:30am Sydney: three days and 22 hours from Friday 1:30pm reads 4 days, Friday to Tuesday.
    expect(countdownWords({ date: '2026-12-22', targetMs: Date.parse('2026-12-22T00:30:00Z'), timed: true }, now, SYDNEY)).toBe('4 days');
  });

  it('says the same days in another reader zone', () => {
    // 2:30am Friday 18 Dec UTC is Thursday 9:30pm in New York: a Monday report is four days away there.
    const now = Date.parse(FRIDAY_AFTERNOON_SYDNEY);
    expect(countdownWords({ date: '2026-12-21', targetMs: 0, timed: false }, now, 'America/New_York')).toBe('4 days');
    expect(countdownWords({ date: '2026-12-21', targetMs: 0, timed: false }, now, SYDNEY)).toBe('3 days');
  });
});

describe('a date-only row lasts through its own market day', () => {
  it('reads each market day on its own clock', () => {
    expect(marketDays(new Date(SATURDAY_MORNING_SYDNEY))).toEqual({ us: '2026-12-18', au: '2026-12-19' });
    const days = marketDays(new Date(SATURDAY_MORNING_SYDNEY));
    expect(stillOnItsMarketDay(earnings('AAA', '2026-12-18'), days)).toBe(true);
    expect(stillOnItsMarketDay(earnings('XYZ.AX', '2026-12-18'), days)).toBe(false);
    expect(stillOnItsMarketDay({ type: 'macro', ticker: null, date: '2026-12-18' }, days)).toBe(false);
  });
});

describe('the calendar page keeps the same rows', () => {
  const events = [earnings('AAA', '2026-12-18'), earnings('XYZ.AX', '2026-12-18'), earnings('CCC', '2026-12-21')];
  const view = (marketToday?: ReturnType<typeof marketDays>) => render(
    <CalendarView signals={[]} events={events} source="live" todayIso="2026-12-19" marketToday={marketToday} zone={SYDNEY} />,
  );

  it('lists a Friday US report on Saturday morning in Sydney, and not a Friday ASX one', () => {
    const { container } = view(marketDays(new Date(SATURDAY_MORNING_SYDNEY)));
    expect(container.textContent).toContain('AAA Earnings');
    expect(container.textContent).not.toContain('XYZ.AX Earnings');
    expect(container.textContent).toContain('CCC Earnings');
  });

  it('says the US report is today in New York when it is opened', () => {
    view(marketDays(new Date(SATURDAY_MORNING_SYDNEY)));
    fireEvent.click(screen.getByText('AAA Earnings'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Today in New York/)).toBeTruthy();
  });

  it('drops it once New York has reached Saturday', () => {
    const { container } = view(marketDays(new Date(SATURDAY_PAST_NEW_YORK_MIDNIGHT)));
    expect(container.textContent).not.toContain('AAA Earnings');
    expect(container.textContent).toContain('CCC Earnings');
  });
});
