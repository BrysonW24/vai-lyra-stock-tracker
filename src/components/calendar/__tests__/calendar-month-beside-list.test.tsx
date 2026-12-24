// @vitest-environment jsdom
/**
 * The month at laptop width (explore-calendar.html: "The month grid stays at 1280, left of the list: same parts, two
 * columns"). The month is the week strip's parts: a week that starts on Monday, the day's number, today marked as
 * today, and an event under its day in the page's own words. A date opens the same event view as its row in the list.
 *
 * Every date here is fixed: "today" is passed in, so the month drawn is December 2026 whenever this runs.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarView } from '@/components/calendar/CalendarView';
import type { CalendarEvent } from '@/lib/calendar';
import type { SignalRow } from '@/types/scanner';

// Made-up companies.
const events: CalendarEvent[] = [
  { id: 'e1', date: '2026-12-15', type: 'earnings', ticker: 'ADBX', title: 'ADBX Earnings', importance: 'high' },
  { id: 'e2', date: '2026-12-17', type: 'macro', ticker: null, title: 'US interest rate decision', importance: 'high' },
  { id: 'e3', date: '2026-12-18', type: 'options_expiry', ticker: null, title: 'Monthly options expiry', importance: 'low' },
  { id: 'e4', date: '2027-01-06', type: 'earnings', ticker: 'NWRX', title: 'NWRX Earnings', importance: 'medium' },
];
const signals = ['ADBX', 'NWRX'].map((symbol) => ({ symbol, status: 'no_signal' })) as unknown as SignalRow[];

/** A window as wide as a laptop's, or a phone's: the view asks the browser which it is. */
const screenIs = (laptop: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({
  matches: laptop && query.includes('1280'), media: query, addEventListener: () => {}, removeEventListener: () => {},
}));
const view = () => render(<CalendarView signals={signals} events={events} source="live" todayIso="2026-12-14" />);
/** The month's rows of days, each cell's words. */
const weeks = () => within(screen.getByRole('table')).getAllByRole('row').slice(1)
  .map((week) => within(week).getAllByRole('cell').map((cell) => cell.textContent ?? ''));
const columns = () => within(screen.getByRole('table')).getAllByRole('columnheader');

beforeEach(() => screenIs(true));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('the month beside the list at laptop width', () => {
  it('is on the page without a tap, beside the same days the list names', () => {
    view();
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'December 2026' })).toBeTruthy();
    // The list is still there: the month does not take its place.
    expect(screen.getByRole('button', { name: /^ADBX.*Earnings/ })).toBeTruthy();
    expect(screen.getByText('US interest rate decision')).toBeTruthy();
  });

  it('waits one tap deeper on a phone, where the week strip leads', () => {
    cleanup();
    screenIs(false);
    view();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('group', { name: 'Weeks with upcoming events' })).toBeTruthy();
  });

  it('starts its week on Monday, as the week strip does', () => {
    view();
    expect(columns().map((column) => column.getAttribute('aria-label'))).toEqual(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
    expect(columns().map((column) => column.textContent)).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    // 1 December 2026 is a Tuesday: one empty day before it, and the 7th starts the next week.
    expect(weeks()[0].slice(0, 3)).toEqual(['', '1', '2']);
    expect(weeks()[1][0]).toBe('7');
    // 1 January 2027 is a Friday.
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByRole('heading', { name: 'January 2027' })).toBeTruthy();
    expect(weeks()[0].slice(3, 6)).toEqual(['', '1', '2']);
  });

  it('names each day of the week on the column itself, with no hidden words inside the month', () => {
    // Hidden words inside a table that can scroll sideways are still laid out at their full width: a hidden
    // "Monday" in each column made the page 549px wide on a 375px phone. The name is on the column instead.
    view();
    const month = screen.getByRole('table');
    expect(month.querySelectorAll('.sr-only').length).toBe(0);
    for (const column of columns()) {
      expect(column.getAttribute('abbr')).toBe(column.getAttribute('aria-label'));
      expect(column.textContent).toBe(column.getAttribute('aria-label')?.[0]);
    }
  });

  it('marks today, and only today, and not in a month today is not in', () => {
    view();
    const today = within(screen.getByRole('table')).getAllByRole('cell').filter((cell) => cell.getAttribute('aria-current') === 'date');
    expect(today.map((cell) => cell.textContent)).toEqual(['14']);
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(within(screen.getByRole('table')).getAllByRole('cell').filter((cell) => cell.getAttribute('aria-current'))).toEqual([]);
  });

  it('names an event under its day in the page\'s own words, not a code', () => {
    view();
    const cells = weeks().flat();
    expect(cells).toContain('15ADBX');
    expect(cells).toContain('17Economy');
    expect(cells).toContain('18Options');
    for (const code of ['MACRO', 'OPEX', 'EARN']) expect(screen.getByRole('table').textContent).not.toContain(code);
  });

  it('opens the event from its day, the same view its row opens', () => {
    view();
    fireEvent.click(within(screen.getByRole('table')).getByRole('button', { name: 'ADBX' }));
    expect(document.querySelector('[aria-label="Earnings detail"]')).toBeTruthy();
  });

  it('goes no further back than this month and no further on than the last day shown', () => {
    view();
    const [back, on] = ['Previous month', 'Next month'].map((name) => screen.getByRole('button', { name }) as HTMLButtonElement);
    expect(back.disabled).toBe(true);
    expect(on.disabled).toBe(false);
    fireEvent.click(on);
    // 30 days from 14 December ends on 12 January: January is the last month.
    expect(on.disabled).toBe(true);
    expect(back.disabled).toBe(false);
  });
});
