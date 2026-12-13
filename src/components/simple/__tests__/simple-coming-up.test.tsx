// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleComingUp } from '@/components/simple/SimpleComingUp';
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
  it('shows the next dated event for a locally held name, excluding unrelated names', () => {
    store([{ symbol: 'BHP.AX', quantity: 1, averageBuyPrice: 10 }]);
    render(<SimpleComingUp data={solo} events={[{ ...event, id: '2', ticker: 'NVDA', title: 'Unrelated results' }, event]} source="live" />);
    expect(screen.getByText(/BHP results/)).toBeTruthy();
    expect(screen.getByText(/BHP results/).querySelector('time')?.getAttribute('datetime')).toBe(date);
    expect(screen.queryByText(/Unrelated results/)).toBeNull();
  });

  it('does not borrow sample events for a Solo holding', () => {
    store([], [{ symbol: 'BHP.AX' }]);
    render(<SimpleComingUp data={solo} events={[event]} source="sample" />);
    expect(screen.getByText('No live calendar events available for your names.')).toBeTruthy();
    expect(screen.queryByText(/BHP results/)).toBeNull();
  });

  it('labels an example event in the demo tour', () => {
    store([], [{ symbol: 'BHP.AX' }]);
    render(<SimpleComingUp data={{ ...solo, mode: 'demo' }} events={[event]} source="sample" />);
    expect(screen.getByText(/BHP results/)).toBeTruthy();
    expect(screen.getByText('Sample').getAttribute('data-mark')).toBe('sample');
  });

  it('uses account names and leaves an honest empty state', () => {
    store();
    const account = { ...solo, mode: 'supabase' as const, watchlist: [{ ...demoDashboardData.watchlist[0]!, symbol: 'BHP.AX' }] };
    render(<SimpleComingUp data={account} events={[]} source="live" />);
    expect(screen.getByText('No dated event for your names in the calendar window.')).toBeTruthy();
  });
});
