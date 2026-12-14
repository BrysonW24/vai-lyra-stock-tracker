// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { comingUpLine, SimpleComingUp } from '@/components/simple/SimpleComingUp';
import type { CalendarEvent } from '@/lib/calendar';
import { demoDashboardData } from '@/lib/demo-data';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const date = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
const event: CalendarEvent = { id: '1', date, type: 'earnings', ticker: 'BHP.AX', title: 'BHP results', importance: 'medium' };
const solo = { ...demoDashboardData, mode: 'solo' as const, portfolio: [], watchlist: [] };

function store(holdings: unknown[] = [], watchlist: unknown[] = []) {
  const values = new Map([
    ['lyra.portfolio.holdings', JSON.stringify(holdings)],
    ['lyra.watchlist.items', JSON.stringify(watchlist)],
  ]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null });
}

describe('Simple Home next event for a saved name', () => {
  it('says the next date for a locally held name, excluding unrelated names', () => {
    store([{ symbol: 'BHP.AX', quantity: 1, averageBuyPrice: 10 }]);
    render(<SimpleComingUp data={solo} events={[{ ...event, id: '2', ticker: 'NVDA', title: 'Unrelated results' }, event]} source="live" />);
    expect(screen.getByText(/^Next: BHP\.AX on /)).toBeTruthy();
    expect(document.body.textContent).not.toContain('NVDA');
  });

  it('counts the names with a date today, and asks for a name when there is none', () => {
    const today = new Date().toISOString().slice(0, 10);
    expect(comingUpLine(['BHP.AX', 'NVDA'], [{ ...event, date: today }], today)).toBe('1 name reports today');
    expect(comingUpLine([], [event], today)).toBe('Add a name to see its next date');
    expect(comingUpLine(['BHP.AX'], [], today)).toBe('No dates for your names yet');
  });

  it('does not borrow sample events for a Solo holding', () => {
    store([], [{ symbol: 'BHP.AX' }]);
    render(<SimpleComingUp data={solo} events={[event]} source="sample" />);
    expect(screen.getByText('No live dates just now')).toBeTruthy();
    expect(screen.queryByText(/Next:/)).toBeNull();
  });

  it('labels an example event in the demo tour', () => {
    store([], [{ symbol: 'BHP.AX' }]);
    render(<SimpleComingUp data={{ ...solo, mode: 'demo' }} events={[event]} source="sample" />);
    expect(screen.getByText(/^Next: BHP\.AX on /)).toBeTruthy();
    expect(screen.getByText('Sample').getAttribute('data-mark')).toBe('sample');
  });
});
