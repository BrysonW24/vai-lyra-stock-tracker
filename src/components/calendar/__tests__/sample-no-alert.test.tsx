// @vitest-environment jsdom
/** No alert is raised from sample dates, on any screen that shows them. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CalendarPage from '@/app/calendar/page';
import { CalendarView } from '@/components/calendar/CalendarView';
import type { SignalRow } from '@/types/scanner';
import type { CalendarEvent } from '@/lib/calendar';

const reads = vi.hoisted(() => ({ data: vi.fn(), calendar: vi.fn() }));
vi.mock('@/lib/data', () => ({ getDashboardData: reads.data }));
vi.mock('@/lib/calendar-live', () => ({ getCalendarEventsLive: reads.calendar }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => children }));

const events: CalendarEvent[] = [{ id: 'e1', date: '2026-12-11', type: 'earnings', ticker: 'NVDA', title: 'NVDA Earnings', importance: 'high' }];
const signals = [{ symbol: 'NVDA', status: 'strong_setup' }] as unknown as SignalRow[];

afterEach(cleanup);

describe('the calendar and sample dates', () => {
  it('raises no event-risk alert from the sample set', () => {
    render(<CalendarView signals={signals} events={events} source="sample" todayIso="2026-12-10" />);
    expect(screen.queryByText(/Event Risk Alert/i)).toBeNull();
  });

  it('still raises it from live dates', () => {
    render(<CalendarView signals={signals} events={events} source="live" todayIso="2026-12-10" />);
    expect(screen.getByText(/Event Risk Alert/i)).toBeTruthy();
  });

  it('shows Solo an honest state, not the sample events', async () => {
    reads.data.mockResolvedValue({ mode: 'solo', signals });
    reads.calendar.mockResolvedValue({ events, source: 'sample', updatedAt: null });
    render(await CalendarPage());
    // Solo has no calendar read, so it says that, never "No upcoming events yet" (an empty calendar).
    expect(screen.getByText('Solo does not have the calendar yet.')).toBeTruthy();
    expect(screen.queryByText('NVDA Earnings')).toBeNull();
  });
});
