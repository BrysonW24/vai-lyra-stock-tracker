// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleAlerts } from '@/components/simple/SimpleAlerts';
import { comingUpLine, SimpleComingUp } from '@/components/simple/SimpleComingUp';
import type { CalendarEvent } from '@/lib/calendar';
import { demoDashboardData } from '@/lib/demo-data';

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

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

  it('opens a saved name in place and keeps a separate way to the full calendar', () => {
    store([], [{ symbol: 'BHP.AX' }]);
    render(<SimpleComingUp data={solo} events={[event]} source="live" />);
    const header = screen.getByText('Coming up');
    expect(header.closest('details')?.open).toBe(false);
    fireEvent.click(header);
    expect(header.closest('details')?.open).toBe(true);
    expect(screen.getByText('Earnings')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open calendar' }).getAttribute('href')).toBe('/calendar');
  });

  it('opens the place to add a name for an account that holds and watches nothing', () => {
    store();
    render(<SimpleComingUp data={{ ...solo, mode: 'supabase', generatedFrom: 'supabase' }} events={[event]} source="live" />);
    expect(screen.getByText('Add a name to see its next date')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Add a name to watch' }).getAttribute('href')).toBe('/watchlist#watch-rule');
    expect(screen.queryByRole('link', { name: 'Open calendar' })).toBeNull();
  });

  it('asks for no name, and links nowhere, when the calendar or the account was not read', () => {
    store();
    const account = { ...solo, mode: 'supabase' as const, generatedFrom: 'supabase' as const };
    render(<SimpleComingUp data={account} events={[]} source="live" unavailable />);
    expect(screen.getByText('The calendar could not be read just now.')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    cleanup();
    render(<SimpleComingUp data={{ ...account, unavailable: true }} events={[event]} source="live" />);
    expect(screen.getByText('Your dates did not load.')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('unfolds only confirmed sends and keeps alert settings reachable', () => {
    const sent = { ...demoDashboardData.alerts[0], symbol: 'TXN', sentAt: '2026-12-11T19:00:00Z', sentStatus: 'sent', alertType: 'reader_level_below' };
    const alerts = [sent, { ...sent, symbol: 'MSFT', sentStatus: 'failed' }];
    render(<SimpleAlerts data={{ ...demoDashboardData, mode: 'supabase', generatedFrom: 'supabase', alerts }} alerts={{ state: 'on', names: 1 }} />);
    const header = screen.getByText('Your alerts');
    fireEvent.click(header);
    expect(header.closest('details')?.open).toBe(true);
    expect(screen.getByText('Below level')).toBeTruthy();
    expect(screen.queryByText('MSFT')).toBeNull();
    expect(screen.getByRole('link', { name: 'Open alert settings' }).getAttribute('href')).toBe('/account/notifications');
  });

  it('names the level a sent alert crossed, as stored when it went out, in the name\'s own currency (revision 3)', () => {
    const sent = { ...demoDashboardData.alerts[0], sentAt: '2026-12-11T19:00:00Z', sentStatus: 'sent' };
    const alerts = [
      { ...sent, symbol: 'TXN', alertType: 'reader_level_below', payload: { target_price: 170, current_price: 168.4 } },
      { ...sent, symbol: 'BHP.AX', alertType: 'reader_level_above', payload: { target_price: 45.5 } },
      { ...sent, symbol: 'NVDA', alertType: 'watchlist_price_move_up_5', payload: null },
    ];
    render(<SimpleAlerts data={{ ...demoDashboardData, mode: 'supabase', generatedFrom: 'supabase', alerts }} alerts={{ state: 'on', names: 3 }} />);
    fireEvent.click(screen.getByText('Your alerts'));
    expect(screen.getByText('Below US$170.00')).toBeTruthy();
    expect(screen.getByText('Above A$45.50')).toBeTruthy();
    expect(screen.getByText('Up 5%')).toBeTruthy();
  });

  it('counts the names with a date today, and asks for a name when there is none', () => {
    const today = new Date().toISOString().slice(0, 10);
    expect(comingUpLine(['BHP.AX', 'NVDA'], [{ ...event, date: today }], today)).toBe('1 name reports today');
    expect(comingUpLine([], [event], today)).toBe('Add a name to see its next date');
    expect(comingUpLine(['BHP.AX'], [], today)).toBe('No dates for your names yet');
  });

  it('keeps today on the New York day after UTC has crossed midnight', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T01:30:00Z'));
    store([], [{ symbol: 'BHP.AX' }]);
    render(<SimpleComingUp data={solo} events={[{ ...event, date: '2026-12-14' }]} source="live" />);
    expect(screen.getByText('1 name reports today')).toBeTruthy();
  });

  it('does not suggest adding a name when the list failed to load', () => {
    store();
    render(<SimpleComingUp data={{ ...solo, mode: 'supabase', unavailable: true }} events={[event]} source="live" />);
    expect(screen.getByText('Your dates did not load.').closest('[role="alert"]')).toBeTruthy();
    expect(screen.queryByText(/Add a name/)).toBeNull();
  });

  it('does not borrow sample events for a Solo holding', () => {
    store([], [{ symbol: 'BHP.AX' }]);
    render(<SimpleComingUp data={solo} events={[event]} source="sample" />);
    // Solo has no calendar read: it says so, in the same words as /calendar and the events card.
    expect(screen.getByText('Solo does not have the calendar yet.')).toBeTruthy();
    expect(screen.queryByText(/Next:/)).toBeNull();
  });

  it('labels an example event in the demo tour', () => {
    store([], [{ symbol: 'BHP.AX' }]);
    render(<SimpleComingUp data={{ ...solo, mode: 'demo' }} events={[event]} source="sample" />);
    expect(screen.getByText(/^Next: BHP\.AX on /)).toBeTruthy();
    expect(screen.getByText('Sample').getAttribute('data-mark')).toBe('sample');
  });
});
