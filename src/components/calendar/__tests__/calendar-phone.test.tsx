// @vitest-environment jsdom
/**
 * The calendar on a phone: every control is a 44px target with a name. "My Events" used to be a
 * bare eye icon under 640px, with nothing for a reader or a screen reader to go by.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CalendarView } from '@/components/calendar/CalendarView';
import type { CalendarEvent } from '@/lib/calendar';
import type { SignalRow } from '@/types/scanner';

const events: CalendarEvent[] = [
  { id: 'e1', date: '2026-12-11', type: 'earnings', ticker: 'NVDA', title: 'NVDA Earnings', importance: 'high' },
  { id: 'e2', date: '2026-12-15', type: 'macro', ticker: null, title: 'FOMC Interest Rate Decision', importance: 'high' },
  { id: 'e3', date: '2026-12-16', type: 'earnings', ticker: 'ZZZZ', title: 'ZZZZ Earnings', importance: 'medium' },
];
const signals = [{ symbol: 'NVDA', status: 'strong_setup' }] as unknown as SignalRow[];
const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
const view = () => render(<CalendarView signals={signals} events={events} source="live" todayIso="2026-12-10" />);

afterEach(cleanup);

describe('calendar controls on a phone', () => {
  it('names "My Events" at every width and reports whether it is on', () => {
    view();
    const mine = screen.getByRole('button', { name: 'My Events' });
    // The words are not hidden under any width.
    for (const node of mine.querySelectorAll('*')) expect(classesOf(node)).not.toContain('hidden');
    expect(mine.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(mine);
    expect(screen.getByRole('button', { name: 'My Events' }).getAttribute('aria-pressed')).toBe('true');
    // It keeps the names Lyra scans and the market-wide events, and drops the rest.
    expect(screen.queryByText('ZZZZ Earnings')).toBeNull();
    expect(screen.getByText('NVDA Earnings')).toBeTruthy();
    expect(screen.getByText('FOMC Interest Rate Decision')).toBeTruthy();
  });

  it('gives the view switch, the type filter and My Events a 44px target', () => {
    view();
    const controls = [screen.getByRole('button', { name: 'Month View' }), screen.getByRole('combobox', { name: 'Show event type' }), screen.getByRole('button', { name: 'My Events' })];
    for (const control of controls) expect(classesOf(control)).toContain('max-md:min-h-11');
    // 16px while typing or choosing, so iOS does not zoom the page.
    expect(classesOf(controls[1])).toContain('max-md:text-base');
  });

  it('gives each agenda row and the month arrows a 44px target', () => {
    view();
    expect(classesOf(screen.getByText('NVDA Earnings').closest('button') as HTMLElement)).toContain('min-h-11');
    fireEvent.click(screen.getByRole('button', { name: 'Month View' }));
    for (const name of ['Previous month', 'Next month']) {
      const arrow = screen.getByRole('button', { name });
      expect(classesOf(arrow)).toEqual(expect.arrayContaining(['h-11', 'w-11', 'md:h-7', 'md:w-7']));
    }
  });
});
