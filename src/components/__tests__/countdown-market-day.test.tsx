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
import type { SignalRow } from '@/types/scanner';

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

/** The countdown shows listings, not results; both are read on their own market's day. */
const listing = (ticker: string, date: string): CalendarEvent => ({
  id: `ipo-${ticker}-${date}`, date, type: 'ipo', ticker, title: `${ticker} Listing`, importance: 'high',
});

/** The companies in these dates are names the scan carries: the calendar leaves out a row Lyra cannot name (walk, 20 Dec). */
const scanned = ['AAA', 'XYZ.AX', 'CCC', 'AIMUF'].map((symbol) => ({ symbol, status: 'no_signal' })) as unknown as SignalRow[];

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function countdownAt(instant: string, events: CalendarEvent[]) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(instant));
  const { container } = render(<CatalystCountdown events={events} calendarSource="live" pageMode="supabase" zone={SYDNEY} />);
  return [...container.querySelectorAll('li')];
}

/** The row's countdown, read from its own label: the one element whose whole text is those words. */
function expectCountdown(row: HTMLElement, words: string) {
  const label = within(row).getByText(words, { exact: true });
  expect(label.textContent).toBe(words);
}

describe('the countdown counts calendar days', () => {
  it('reads Friday to Monday as 3 days, with Today and 1 day before it, on a Friday afternoon in Sydney', () => {
    const rows = countdownAt(FRIDAY_AFTERNOON_SYDNEY, [listing('AAA', '2026-12-18'), listing('BBB', '2026-12-19'), listing('CCC', '2026-12-21')]);
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('AAA Listing');
    expectCountdown(rows[0], 'Today');
    expect(rows[1].textContent).toContain('BBB Listing');
    expectCountdown(rows[1], '1 day');
    expect(rows[2].textContent).toContain('CCC Listing');
    expectCountdown(rows[2], '3 days');
  });

  it('keeps a Friday US listing on Saturday morning in Sydney, as today in New York', () => {
    const rows = countdownAt(SATURDAY_MORNING_SYDNEY, [listing('AAA', '2026-12-18'), listing('CCC', '2026-12-21')]);
    expect(rows[0].textContent).toContain('AAA Listing');
    expect(rows[0].textContent).toContain('Fri 18 Dec');
    expectCountdown(rows[0], 'Today in New York');
    expectCountdown(rows[1], '2 days');
  });

  it('drops a Friday ASX listing at Sydney midnight, its own market day', () => {
    const rows = countdownAt(SATURDAY_MORNING_SYDNEY, [listing('XYZ.AX', '2026-12-18'), listing('CCC', '2026-12-21')]);
    expect(rows.map((row) => row.textContent).join(' ')).not.toContain('XYZ.AX');
  });

  it('drops the Friday US listing once New York has reached Saturday', () => {
    const rows = countdownAt(SATURDAY_PAST_NEW_YORK_MIDNIGHT, [listing('AAA', '2026-12-18'), listing('CCC', '2026-12-21')]);
    expect(rows.map((row) => row.textContent).join(' ')).not.toContain('AAA');
    expectCountdown(rows[0], '2 days');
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
    expect(stillOnItsMarketDay(listing('AAA', '2026-12-18'), days)).toBe(true);
    expect(stillOnItsMarketDay(listing('XYZ.AX', '2026-12-18'), days)).toBe(false);
    expect(stillOnItsMarketDay({ type: 'macro', ticker: null, date: '2026-12-18' }, days)).toBe(false);
  });
});

/** The tickers of the company rows in the list, in order. */
const tickersIn = (root: HTMLElement) => within(root).getAllByRole('button').map((button) => ['AAA', 'XYZ.AX', 'CCC'].find((ticker) => within(button).queryByText(ticker))).filter(Boolean);

describe('the calendar page keeps the same rows', () => {
  const events = [earnings('AAA', '2026-12-18'), earnings('XYZ.AX', '2026-12-18'), earnings('CCC', '2026-12-21')];
  const view = (marketToday?: ReturnType<typeof marketDays>) => render(
    <CalendarView signals={scanned} events={events} source="live" todayIso="2026-12-19" marketToday={marketToday} zone={SYDNEY} />,
  );

  it('lists a Friday US report on Saturday morning in Sydney, and not a Friday ASX one', () => {
    const { container } = view(marketDays(new Date(SATURDAY_MORNING_SYDNEY)));
    expect(tickersIn(container)).toEqual(['AAA', 'CCC']);
  });

  it('says the US report is today in New York when it is opened', () => {
    view(marketDays(new Date(SATURDAY_MORNING_SYDNEY)));
    fireEvent.click(screen.getByText('AAA').closest('button')!);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Today in New York/)).toBeTruthy();
  });

  it('drops it once New York has reached Saturday', () => {
    const { container } = view(marketDays(new Date(SATURDAY_PAST_NEW_YORK_MIDNIGHT)));
    expect(tickersIn(container)).toEqual(['CCC']);
  });
});

describe('what the countdown and the calendar say about whose dates they are', () => {
  it('names the ticker once in a countdown row', () => {
    const rows = countdownAt(FRIDAY_AFTERNOON_SYDNEY, [listing('AIMUF', '2026-12-21')]);
    expect(rows[0].textContent).toContain('AIMUF Listing');
    expect(rows[0].textContent).not.toContain('AIMUF: AIMUF');
  });

  it("counts to economy and listing dates only: a company's results are on Coming up and the calendar", () => {
    const minutes: CalendarEvent = { id: 'rba-minutes-2026-12-22', date: '2026-12-22', type: 'macro', ticker: null, title: 'RBA Board Minutes (11:30am Sydney)', importance: 'high' };
    const rows = countdownAt(FRIDAY_AFTERNOON_SYDNEY, [earnings('AIMUF', '2026-12-21'), listing('CCC', '2026-12-21'), minutes]);
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('CCC Listing');
    expect(rows[1].textContent).toContain('Reserve Bank minutes');
    expect(document.body.textContent).not.toContain('AIMUF');
  });

  const mixed: CalendarEvent[] = [
    earnings('AIMUF', '2026-12-21'),
    { id: 'rba-minutes-2026-12-22', date: '2026-12-22', type: 'macro', ticker: null, title: 'RBA Board Minutes (11:30am Sydney)', importance: 'medium' },
  ];
  const mine = () => render(<CalendarView signals={scanned} events={mixed} source="live" todayIso="2026-12-18" ownSymbols={['NVDA']} zone={SYDNEY} />);

  it('says an empty Earnings filter is empty for the reader\'s names, and Show all names keeps the filter', () => {
    mine();
    fireEvent.click(screen.getByRole('button', { name: 'My names' }));
    expect(screen.getByRole('button', { name: 'My names' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Earnings' }));
    expect(screen.getByText('No earnings for your names in the next 30 days')).toBeTruthy();
    expect(screen.getByText('Other names have earnings in this window.')).toBeTruthy();
    expect(screen.queryByText('Nothing in the next 30 days')).toBeNull();
    expect(screen.queryByText(/wider market/)).toBeNull();
    const all = screen.getByRole('button', { name: 'Show all names' });
    expect(all.getAttribute('class')).toMatch(/\bmin-h-11\b/);
    fireEvent.click(all);
    expect(screen.getByText('AIMUF').closest('button')).toBeTruthy();
    expect(screen.queryByText('RBA Board Minutes')).toBeNull();
    expect(screen.getByRole('button', { name: 'My names' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('keeps the old words when no name has a date of that kind', () => {
    render(<CalendarView signals={scanned} events={[mixed[1]]} source="live" todayIso="2026-12-18" ownSymbols={['NVDA']} zone={SYDNEY} />);
    fireEvent.click(screen.getByRole('button', { name: 'My names' }));
    fireEvent.click(screen.getByRole('button', { name: 'Earnings' }));
    expect(screen.queryByRole('button', { name: 'Show all names' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Show all events' })).toBeTruthy();
  });

  it('gives each month-grid event a 28px mouse target and 44px on touch', () => {
    render(<CalendarView signals={scanned} events={mixed} source="live" todayIso="2026-12-18" zone={SYDNEY} />);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Month view' }));
    const chips = [...document.querySelectorAll('button[title]')].filter((b) => / - /.test(b.getAttribute('title') ?? ''));
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) {
      expect(chip.getAttribute('class')).toMatch(/(^|\s)min-h-7(\s|$)/);
      expect(chip.getAttribute('class')).toMatch(/pointer-coarse:min-h-11/);
    }
  });
});
