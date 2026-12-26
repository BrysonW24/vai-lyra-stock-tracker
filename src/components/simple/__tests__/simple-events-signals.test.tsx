// @vitest-environment jsdom
/** The two Home cards that replaced the Signals and Catalyst radar boards. */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleEvents } from '@/components/simple/SimpleEvents';
import { SimpleSignals } from '@/components/simple/SimpleSignals';
import type { CalendarEvent } from '@/lib/calendar';
import { demoDashboardData } from '@/lib/demo-data';
import { changesSince, setupChanges } from '@/lib/setup-changes';
import type { DashboardData, SignalRow } from '@/types/scanner';

vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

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
    expect(await screen.findByText('None this week')).toBeTruthy();
    expect(screen.queryByText('The calendar could not be read just now.')).toBeNull();
  });

  it('says so when the calendar could not be read, never an empty week', () => {
    render(<SimpleEvents data={live()} events={[]} source="sample" />);
    expect(screen.getByText('The calendar could not be read just now.')).toBeTruthy();
    expect(screen.queryByText('None this week')).toBeNull();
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

  const line = demoDashboardData.thresholds.alert;
  const scored = (rows: Array<[score: number, delta: number]>, over: Partial<SignalRow> = {}): SignalRow[] =>
    rows.map(([score, scoreDelta], i) => ({ ...demoDashboardData.signals[i % demoDashboardData.signals.length]!, symbol: `N${i}`, companyName: `Name ${i}`, score, scoreDelta, ...over }));
  const words = (container: HTMLElement) => [...container.querySelectorAll('[data-changes] > li')].map((row) => row.textContent ?? '');

  it('shows the names that crossed the strong line, new ones first, three at most', () => {
    // N0 left it, N1 and N3 crossed it, N2 moved a long way under it, N4 was already above it.
    const signals = scored([[line - 1, -4], [line + 3, 5], [line - 20, -19], [line, 1], [line + 10, 8]]);
    const { container } = render(<SimpleSignals data={data({ signals })} />);
    const rows = words(container);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('N1');
    expect(rows[0]).toContain('New');
    expect(rows[1]).toContain('N3');
    expect(rows[2]).toContain('N0');
    expect(rows[2]).toContain('Left');
    expect(container.querySelector('[data-changes] a')?.getAttribute('href')).toBe('/tickers/N1');
  });

  it('says there are none when no name crossed the line, in the header alone', () => {
    const { container } = render(<SimpleSignals data={data({ signals: scored([[line - 20, -19], [line + 10, 8]]) })} />);
    expect(screen.getByText('No changes since the last scan')).toBeTruthy();
    expect(container.querySelector('[data-changes]')).toBeNull();
  });

  it('measures "no changes" from the day the filled card names, never from another scan', () => {
    const daily = { scoredOn: 'daily' as const, scoredDay: '2026-12-21', sample: false };
    vi.useFakeTimers({ now: new Date('2026-12-22T02:00:00Z'), toFake: ['Date'] });
    render(<SimpleSignals data={data({ signals: scored([[line - 20, -19]], daily) })} />);
    expect(screen.getByText('No changes since Friday')).toBeTruthy();
    cleanup();
    render(<SimpleSignals data={data({ signals: scored([[line + 3, 5]], daily) })} />);
    expect(screen.getByText('Since Friday')).toBeTruthy();
  });

  it('counts no crossing for a first scan, an unread score or a sample row', () => {
    const [first, unread, sample] = scored([[line + 5, Number.NaN], [Number.NaN, 9], [line + 5, 9]]);
    expect(setupChanges([first!, unread!, { ...sample!, sample: true }], line)).toEqual([]);
    expect(setupChanges([{ ...sample!, sample: true }], line, true)).toHaveLength(1);
  });

  it('names the trading day the change is from only when every score is a daily one', () => {
    const daily = (scoredDay: string, symbol = 'NVDA') => ({ symbol, scoredOn: 'daily' as const, scoredDay });
    // Friday 18 December against Thursday; Monday 21 December against Friday.
    expect(changesSince([daily('2026-12-18')], new Date('2026-12-19T02:00:00Z'))).toBe('Since Thursday');
    expect(changesSince([daily('2026-12-21')], new Date('2026-12-22T02:00:00Z'))).toBe('Since Friday');
    // Monday 28 December against Thursday the 24th: Christmas Day is a holiday.
    expect(changesSince([daily('2026-12-28')], new Date('2026-12-29T02:00:00Z'))).toBe('Since Thursday');
    expect(changesSince([daily('2026-12-18'), { symbol: 'AMD', scoredOn: 'hourly', scoredDay: null }])).toBe('Since the last scan');
    expect(changesSince([])).toBe('Since the last scan');
    // Scores that stopped weeks ago give the date.
    expect(changesSince([daily('2026-12-18')], new Date('2027-01-08T02:00:00Z'))).toBe('Since Thu 17 Dec');
    // Each exchange measures from its own trading day before: New York can be a day behind Sydney.
    const later = new Date('2026-12-18T02:00:00Z');
    expect(changesSince([daily('2026-12-16'), daily('2026-12-17', 'BHP.AX')], later)).toBe('Since US Tuesday, ASX Wednesday');
    // 28 December is a holiday in Sydney and not in New York, so one scored day has two days before it.
    expect(changesSince([daily('2026-12-29'), daily('2026-12-29', 'BHP.AX')], new Date('2026-12-30T02:00:00Z'))).toBe('Since ASX Thursday, US Monday');
    expect(changesSince([daily('2026-12-16'), daily('2026-12-17', 'AMD')], later)).toBe('Since the trading day before');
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
