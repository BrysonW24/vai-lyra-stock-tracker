// @vitest-environment jsdom
/**
 * The calendar on a phone: every control is a 44px target with a name. "My names" used to be a
 * bare eye icon under 640px, with nothing for a reader or a screen reader to go by.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CalendarView } from '@/components/calendar/CalendarView';
import type { CalendarEvent } from '@/lib/calendar';
import type { SignalRow } from '@/types/scanner';

const events: CalendarEvent[] = [
  { id: 'e1', date: '2026-12-11', type: 'earnings', ticker: 'NVDA', title: 'NVDA Earnings', importance: 'high' },
  { id: 'e2', date: '2026-12-15', type: 'macro', ticker: null, title: 'FOMC Interest Rate Decision', importance: 'high' },
  { id: 'e3', date: '2026-12-16', type: 'earnings', ticker: 'ZZZZ', title: 'ZZZZ Earnings', importance: 'medium' },
];
// Every company in these dates is a name the scan carries: the calendar leaves out a row Lyra cannot name (walk, 20 Dec).
const signals = [
  { symbol: 'NVDA', status: 'strong_setup' },
  ...['ZZZZ', 'AAPL', 'MSFT', 'AMZN'].map((symbol) => ({ symbol, status: 'no_signal' })),
] as unknown as SignalRow[];
const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
/** A company's row, found by its ticker: the whole row is one button, "NVDA ... Earnings". */
const row = (ticker: string) => screen.queryByRole('button', { name: new RegExp(`^${ticker}.*Earnings`) });
/** The month grid on a phone waits in the More sheet. */
const openMonth = () => {
  fireEvent.click(screen.getByRole('button', { name: 'More' }));
  fireEvent.click(screen.getByRole('button', { name: 'Month view' }));
};
const view = () => render(<CalendarView signals={signals} events={events} source="live" todayIso="2026-12-10" />);

afterEach(cleanup);

/** Font size in px on a phone, from the size classes an element carries. The page font is 15px. */
const SIZES: Record<string, number> = { xs: 12, sm: 13.125, base: 15, lg: 16.875, xl: 18.75, '2xl': 22.5 };
function phoneSize(el: Element): number | null {
  const classes = classesOf(el);
  const phone = classes.map((cls) => cls.match(/^max-md:text-(xs|sm|base|lg|xl|2xl)$/)).find(Boolean);
  if (phone) return SIZES[phone[1]];
  for (const cls of classes) {
    const px = cls.match(/^text-\[(\d+(?:\.\d+)?)px\]$/);
    if (px) return Number(px[1]);
    const named = cls.match(/^text-(xs|sm|base|lg|xl|2xl)$/);
    if (named) return SIZES[named[1]];
  }
  return null;
}
/** Every piece of text under `root` that would paint under 12px on a phone, as "words (size)". */
function textUnder12(root: Element): string[] {
  const small: string[] = [];
  for (const el of root.querySelectorAll('*')) {
    const words = [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent?.trim() ?? '').join(' ').trim();
    if (!words) continue;
    // The size comes from the element itself or the nearest parent that sets one.
    let size: number | null = null;
    for (let at: Element | null = el; at && size === null; at = at.parentElement) size = phoneSize(at);
    if (size !== null && size < 12) small.push(`${words} (${size}px)`);
  }
  return small;
}

/** A day with four events, so the month cell has two it shows and two behind "+2 more". */
const busyDay: CalendarEvent[] = [
  { id: 'b1', date: '2026-12-17', type: 'earnings', ticker: 'AAPL', title: 'AAPL Earnings', importance: 'high' },
  { id: 'b2', date: '2026-12-17', type: 'earnings', ticker: 'MSFT', title: 'MSFT Earnings', importance: 'high' },
  { id: 'b3', date: '2026-12-17', type: 'earnings', ticker: 'AMZN', title: 'AMZN Earnings', importance: 'medium' },
  { id: 'b4', date: '2026-12-17', type: 'macro', ticker: null, title: 'CPI Release', importance: 'high' },
];

describe('calendar controls on a phone', () => {
  it('names "My names" at every width and reports whether it is on', () => {
    render(<CalendarView signals={signals} events={events} source="live" todayIso="2026-12-10" ownSymbols={['NVDA']} />);
    const mine = screen.getByRole('button', { name: 'My names' });
    // The words are not hidden under any width.
    for (const node of mine.querySelectorAll('*')) expect(classesOf(node)).not.toContain('hidden');
    // The page opens on All, as explore-calendar.html draws it.
    expect(mine.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('true');
    expect(row('ZZZZ')).toBeTruthy();
    fireEvent.click(mine);
    expect(mine.getAttribute('aria-pressed')).toBe('true');
    // My names keeps the reader's names and market-wide events.
    expect(row('ZZZZ')).toBeNull();
    expect(row('NVDA')).toBeTruthy();
    expect(screen.getByText('FOMC Interest Rate Decision')).toBeTruthy();
    fireEvent.click(mine);
    expect(row('ZZZZ')).toBeTruthy();
  });

  it('gives the view switch, the type filter and My names a 44px target', () => {
    view();
    const controls = [screen.getByRole('button', { name: 'More' }), screen.getByRole('button', { name: 'My names' })];
    for (const control of controls) expect(classesOf(control)).toContain('max-md:min-h-11');
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(classesOf(screen.getByRole('button', { name: 'Month view' }))).toContain('min-h-11');
  });

  it('gives each agenda row and the month arrows a 44px target', () => {
    view();
    // 52px, the kit row's height, over the 44px floor.
    expect(classesOf(row('NVDA')!)).toContain('min-h-[52px]');
    openMonth();
    for (const name of ['Previous month', 'Next month']) {
      const arrow = screen.getByRole('button', { name });
      expect(classesOf(arrow)).toEqual(expect.arrayContaining(['h-11', 'w-11', 'md:h-7', 'md:w-7']));
    }
  });
});

describe('calendar text on a phone', () => {
  it('has no text under 12px in the agenda, on live or sample dates', () => {
    const live = view();
    expect(textUnder12(live.container)).toEqual([]);
    // The agenda does carry the small labels this is about, so an empty list is not an empty page.
    expect(live.container.querySelectorAll('[class*="text-xs"]').length).toBeGreaterThan(0);
    live.unmount();

    const sample = render(<CalendarView signals={signals} events={events} source="sample" todayIso="2026-12-10" />);
    expect(screen.getAllByText(/sample/i).length).toBeGreaterThan(0);
    expect(textUnder12(sample.container)).toEqual([]);
  });

  it('has no text under 12px in the month grid or in an open event', () => {
    const { container } = render(<CalendarView signals={signals} events={[...events, ...busyDay]} source="sample" todayIso="2026-12-10" />);
    openMonth();
    expect(screen.getByRole('button', { name: '+2 more' })).toBeTruthy();
    expect(textUnder12(container)).toEqual([]);

    // The drawer for an event opens over the page: its labels and tags count too.
    fireEvent.click(within(screen.getByRole('table')).getByRole('button', { name: /NVDA/ }));
    expect(screen.getAllByText('Importance').length).toBeGreaterThan(0);
    expect(document.querySelector('[aria-label="Earnings detail"]')).toBeTruthy();
    expect(textUnder12(document.body)).toEqual([]);
    // The opened event's own Back is a 44px target at every width. It took the place of Close when the event
    // became its own view, as the render draws it.
    // (Found by its label: a role lookup trips jsdom on the open drawer's styles.)
    expect(classesOf(document.querySelector('[role="dialog"] button[aria-label="Back"]') as Element)).toEqual(expect.arrayContaining(['h-11', 'w-11']));
  });
});

describe('a busy day in the month grid on a phone', () => {
  it('gives each event and "+2 more" a 44px target', () => {
    render(<CalendarView signals={signals} events={[...events, ...busyDay]} source="live" todayIso="2026-12-10" />);
    openMonth();
    const grid = within(screen.getByRole('table'));
    for (const button of grid.getAllByRole('button')) expect(classesOf(button), button.textContent ?? '').toContain('max-md:min-h-11');
    expect(classesOf(grid.getByRole('button', { name: '+2 more' }))).toContain('max-md:text-xs');
  });

  it('opens the rest of the day from "+2 more" and closes it again', () => {
    render(<CalendarView signals={signals} events={[...events, ...busyDay]} source="live" todayIso="2026-12-10" />);
    openMonth();
    const grid = within(screen.getByRole('table'));
    const shown = () => grid.getAllByRole('button').map((button) => button.textContent?.trim());
    expect(shown()).toEqual(expect.arrayContaining(['AAPL', 'MSFT', '+2 more']));
    expect(shown()).not.toContain('AMZN');

    const more = grid.getByRole('button', { name: '+2 more' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    expect(shown()).toEqual(expect.arrayContaining(['AAPL', 'MSFT', 'AMZN', 'Economy', 'Show fewer']));
    const fewer = grid.getByRole('button', { name: 'Show fewer' });
    expect(fewer.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(fewer);
    expect(shown()).not.toContain('AMZN');
  });
});

describe('the week strip and local announcement times', () => {
  it('filters a date, lets the reader clear it and switches to another type', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Fri 11 Dec, events' }));
    expect(row('NVDA')).toBeTruthy();
    expect(row('ZZZZ')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show all dates' }));
    expect(row('ZZZZ')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Economy' }));
    expect(screen.getByText('FOMC Interest Rate Decision')).toBeTruthy();
    expect(row('NVDA')).toBeNull();
  });

  it('places the timed Fed announcement on the following Sydney day but keeps an untimed earnings date', () => {
    const fed = { ...events[1], id: 'fomc-decision-2026-12-15', title: 'Fed decision (2:00pm ET)' };
    // NVDA is a name the scan carries, with no setup: its row is named and raises no risk alert.
    render(<CalendarView zone="Australia/Sydney" signals={[{ symbol: 'NVDA', status: 'no_signal' }] as unknown as SignalRow[]} events={[events[0], fed]} source="live" todayIso="2026-12-10" />);
    expect(screen.getByText('6:00am Sydney')).toBeTruthy();
    expect(screen.getByText('Wed 16 Dec')).toBeTruthy();
    expect(screen.getByText('Fri 11 Dec')).toBeTruthy();
    expect(screen.queryByText('Tue 15 Dec')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Wed 16 Dec, events' }));
    expect(screen.getByText('Fed decision')).toBeTruthy();
    expect(row('NVDA')).toBeNull();
  });
});

describe('the event types sheet', () => {
  it('opens from More, lists every type, and filters to the one chosen', () => {
    render(<CalendarView signals={signals} events={events} source="live" todayIso="2026-12-10" ownSymbols={['NVDA']} />);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    for (const name of ['All event types', 'Earnings', 'Economy', 'Conferences', 'Product launches', 'Investor days', 'Options expiry', 'Listings']) {
      expect(screen.getByLabelText(name)).toBeTruthy();
    }
    fireEvent.click(screen.getByLabelText('Earnings'));
    expect(screen.queryByText('FOMC Interest Rate Decision')).toBeNull();
    expect(row('NVDA')).toBeTruthy();
    // Done closes it, with the choice kept.
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(row('NVDA')).toBeTruthy();
  });

  it('names the type when it has nothing but other types have events', () => {
    const only = events.filter((e) => e.type === 'earnings');
    render(<CalendarView signals={signals} events={only} source="live" todayIso="2026-12-10" />);
    fireEvent.click(screen.getByRole('button', { name: 'Economy' }));
    expect(screen.getByText('Nothing due in the next 30 days')).toBeTruthy();
    expect(screen.getByText('Other event types have events in this window.')).toBeTruthy();
    expect(screen.queryByText('Nothing in the next 30 days')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show all events' })).toBeTruthy();
  });

  it('says Nothing on this date for a chosen day that has no events left', () => {
    const { rerender } = render(<CalendarView signals={signals} events={events} source="live" todayIso="2026-12-10" />);
    fireEvent.click(screen.getByRole('button', { name: 'Fri 11 Dec, events' }));
    rerender(<CalendarView signals={signals} events={events.filter((e) => e.id !== 'e1')} source="live" todayIso="2026-12-10" />);
    expect(screen.getByText('Nothing on this date')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Show all events' })).toBeTruthy();
  });

  it('keeps Nothing in the next 30 days for a window with no events at all', () => {
    render(<CalendarView signals={signals} events={[]} source="live" todayIso="2026-12-10" />);
    expect(screen.getByText('Nothing in the next 30 days')).toBeTruthy();
  });
});
