// @vitest-environment jsdom
/**
 * Solo has no calendar read at all, so where the calendar would be it says so in one true sentence, on /calendar and
 * on Home's "Events that could move a name". "Could not be read just now" stays for a real failed read, and "nothing on
 * the calendar" for a read that came back empty.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CalendarPage from '@/app/calendar/page';
import { SimpleEvents } from '@/components/simple/SimpleEvents';
import type { CalendarEvent } from '@/lib/calendar';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';

const reads = vi.hoisted(() => ({ data: vi.fn(), calendar: vi.fn() }));
vi.mock('@/lib/data', () => ({ getDashboardData: reads.data }));
vi.mock('@/lib/calendar-live', () => ({ getCalendarEventsLive: reads.calendar }));
vi.mock('@/lib/local-day-server', () => ({ savedZone: async () => null }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

afterEach(() => { cleanup(); vi.useRealTimers(); });

const SOLO = 'Solo does not have the calendar yet.';
const FAILED = 'The calendar could not be read just now.';
const sampleEvent: CalendarEvent = { id: 'e1', date: '2026-12-21', type: 'earnings', ticker: 'NVDA', title: 'NVDA Earnings', importance: 'high' };
const dashboard = (mode: DashboardData['mode']) => ({ ...demoDashboardData, mode, portfolio: [], watchlist: [] }) as DashboardData;

describe('/calendar', () => {
  it('in Solo says Solo has no calendar, not that nothing is coming, and shows no sample date', async () => {
    reads.data.mockResolvedValue(dashboard('solo'));
    reads.calendar.mockResolvedValue({ events: [sampleEvent], source: 'sample', updatedAt: null });
    render(await CalendarPage());
    expect(screen.getByText(SOLO)).toBeTruthy();
    expect(screen.getByText('No sample dates are shown in its place.')).toBeTruthy();
    expect(screen.queryByText(/No upcoming events yet/i)).toBeNull();
    expect(screen.queryByText('NVDA Earnings')).toBeNull();
  });

  it('on the main site, a read with no rows and no ABS or RBA date due is still an empty calendar', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2028-03-01T00:00:00Z') });
    reads.data.mockResolvedValue(dashboard('supabase'));
    reads.calendar.mockResolvedValue({ events: [], source: 'live', updatedAt: null });
    render(await CalendarPage());
    expect(screen.getByText(/No upcoming events yet/i)).toBeTruthy();
    expect(screen.queryByText(SOLO)).toBeNull();
  });

  it('on the main site, a failed read says the calendar could not be loaded', async () => {
    reads.data.mockResolvedValue(dashboard('supabase'));
    reads.calendar.mockResolvedValue({ events: [], source: 'live', updatedAt: null, unavailable: true });
    render(await CalendarPage());
    expect(screen.getByText('Lyra could not read the calendar.')).toBeTruthy();
    expect(screen.queryByText(SOLO)).toBeNull();
  });
});

describe("Home's Events that could move a name", () => {
  it('in Solo says Solo has no calendar, never that it could not be read', () => {
    render(<SimpleEvents data={dashboard('solo')} events={[sampleEvent]} source="sample" />);
    expect(screen.getByText(SOLO)).toBeTruthy();
    expect(screen.queryByText(FAILED)).toBeNull();
    expect(screen.queryByText('NVDA Earnings')).toBeNull();
  });

  it('says a real failed read could not be read, never an empty week', () => {
    render(<SimpleEvents data={dashboard('supabase')} events={[]} source="live" unavailable />);
    expect(screen.getByText(FAILED)).toBeTruthy();
    expect(screen.queryByText('None this week')).toBeNull();
    expect(screen.queryByText(SOLO)).toBeNull();
  });
});

describe("Solo with main's calendar (founder, 18 Dec: \"Yes, show it\")", () => {
  it('loaded: Home shows the dates for the reader\'s names, and no Solo or failure sentence', async () => {
    const { findByText } = render(<SimpleEvents data={{ ...dashboard('solo'), signals: demoDashboardData.signals }} events={[{ ...sampleEvent, ticker: demoDashboardData.signals[0]!.symbol, date: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10) }]} source="live" />);
    expect(await findByText('This week')).toBeTruthy();
    expect(screen.queryByText(SOLO)).toBeNull();
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('failed: Home says it could not be read and when it was last read, with no dates', async () => {
    const lastReadAt = new Date(Date.now() - 60 * 60_000).toISOString();
    const { findByText } = render(<SimpleEvents data={dashboard('solo')} events={[]} source="live" unavailable lastReadAt={lastReadAt} />);
    expect(screen.getByText(FAILED)).toBeTruthy();
    expect(await findByText(/^It was last read \d{1,2}(?::\d{2})?[ap]m (?:today|yesterday)\.$/)).toBeTruthy();
    expect(screen.queryByText(SOLO)).toBeNull();
  });

  it('failed: /calendar says it could not be read and when it was last read, with no dates', async () => {
    reads.data.mockResolvedValue(dashboard('solo'));
    reads.calendar.mockResolvedValue({ events: [], source: 'live', updatedAt: null, unavailable: true, lastReadAt: new Date(Date.now() - 60 * 60_000).toISOString() });
    render(await CalendarPage());
    expect(screen.getByText(FAILED)).toBeTruthy();
    expect(screen.getByText(/^It was last read /)).toBeTruthy();
    expect(screen.queryByText(SOLO)).toBeNull();
    expect(screen.queryByText('NVDA Earnings')).toBeNull();
  });

  it('failed with no good load yet: the plain failed read, never sample dates', async () => {
    reads.data.mockResolvedValue(dashboard('solo'));
    reads.calendar.mockResolvedValue({ events: [], source: 'live', updatedAt: null, unavailable: true, lastReadAt: null });
    render(await CalendarPage());
    expect(screen.getByText('Lyra could not read the calendar.')).toBeTruthy();
    expect(screen.queryByText('NVDA Earnings')).toBeNull();
  });
});
