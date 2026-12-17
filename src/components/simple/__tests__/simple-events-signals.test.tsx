// @vitest-environment jsdom
/** The two Home cards that replaced the Signals and Catalyst radar boards. */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleEvents } from '@/components/simple/SimpleEvents';
import { SimpleSignals } from '@/components/simple/SimpleSignals';
import type { CalendarEvent } from '@/lib/calendar';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';

vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
afterEach(cleanup);

describe('Events that could move a name', () => {
  const today = new Date();
  const day = (offset: number) => new Date(today.getTime() + offset * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' });
  const event = (id: string, ticker: string, offset: number): CalendarEvent => ({ id, date: day(offset), type: 'earnings', ticker, title: `${ticker} results`, importance: 'medium' });
  const live = (extra: Partial<DashboardData> = {}): DashboardData => ({ ...demoDashboardData, mode: 'supabase', portfolio: [], watchlist: [{ symbol: 'NVDA' }] as DashboardData['watchlist'], ...extra }) as DashboardData;
  const scanned = demoDashboardData.signals[0]!.symbol;

  it('lists the reader\'s names first, then other scanned names, three at most', async () => {
    const events = [event('a', scanned, 2), event('b', 'NVDA', 3), event('c', scanned, 4), event('d', scanned, 5)];
    const { container } = render(<SimpleEvents data={live()} events={events} source="live" />);
    await waitFor(() => expect(container.querySelectorAll('[data-events] > li').length).toBe(3));
    expect(container.querySelector('[data-events] > li')?.textContent).toContain('NVDA');
    expect(container.querySelector('[data-mark]')).toBeNull();
  });

  it('says the calendar was read and the week is empty', async () => {
    render(<SimpleEvents data={live()} events={[]} source="live" />);
    expect(await screen.findByText('Nothing on the calendar this week')).toBeTruthy();
    expect(screen.queryByText('None this week')).toBeNull();
  });

  it('says so when the calendar could not be read, never an empty week', () => {
    render(<SimpleEvents data={live()} events={[]} source="sample" />);
    expect(screen.getByText('The calendar could not be read just now.')).toBeTruthy();
    expect(screen.queryByText('Nothing on the calendar this week')).toBeNull();
  });

  it('shows sample dates on the demo tour only, marked', async () => {
    const { container } = render(<SimpleEvents data={live({ mode: 'demo' })} events={[event('a', scanned, 2)]} source="sample" />);
    await waitFor(() => expect(container.querySelectorAll('[data-events] > li').length).toBe(1));
    expect(screen.getByText('Sample')).toBeTruthy();
  });

  it('shows no list age when no hand-kept row is on screen', async () => {
    const { container } = render(<SimpleEvents data={live()} events={[event('a', scanned, 2)]} source="live" />);
    await waitFor(() => expect(container.querySelectorAll('[data-events] > li').length).toBe(1));
    expect(container.querySelector('[data-list-age]')).toBeNull();
  });

  it('says so when the read failed', () => {
    render(<SimpleEvents data={live({ unavailable: true })} events={[]} source="live" />);
    expect(screen.getByText('Events are unavailable just now.')).toBeTruthy();
  });
});

describe('Recent setup changes', () => {
  const data = (extra: Partial<DashboardData> = {}): DashboardData => ({ ...demoDashboardData, mode: 'supabase', ...extra }) as DashboardData;

  it('shows the biggest moves with the change in words, three at most', () => {
    const { container } = render(<SimpleSignals data={data()} />);
    const rows = container.querySelectorAll('[data-changes] > li');
    expect(rows.length).toBe(3);
    expect(container.textContent).toContain('upgraded to Strong Setup');
    expect(container.textContent).toContain('+9 points');
    expect(container.textContent).toContain('-12 points');
  });

  it('says there are none, in the header alone', () => {
    const { container } = render(<SimpleSignals data={data({ signalChanges: [] })} />);
    expect(screen.getByText('No changes since the last scan')).toBeTruthy();
    expect(container.querySelector('[data-changes]')).toBeNull();
  });

  it('says so when the read failed, and shows no changes', () => {
    const { container } = render(<SimpleSignals data={data({ unavailable: true })} />);
    expect(screen.getByText('Setup changes are unavailable just now.')).toBeTruthy();
    expect(container.querySelector('[data-changes]')).toBeNull();
  });

  it('carries the Sample mark on the demo data', () => {
    render(<SimpleSignals data={data({ mode: 'demo' })} />);
    expect(screen.getByText('Sample')).toBeTruthy();
  });
});
