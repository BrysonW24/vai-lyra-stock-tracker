import { AppShell } from '@/components/AppShell';
import { PageHeading } from '@/components/PageHeading';
import { CalendarView } from '@/components/calendar/CalendarView';
import { DataUnavailable, NothingSyncedYet } from '@/components/DataUnavailable';
import { getCalendarEventsLive } from '@/lib/calendar-live';
import { getDashboardData } from '@/lib/data';
import { localDayIso } from '@/lib/local-day';
import { savedZone } from '@/lib/local-day-server';

export const metadata = { title: 'Calendar' };
// Applies to the statically-cacheable DEMO render only: configured deploys are
// per-request dynamic because the Supabase server client reads cookies(). Kept so a
// keyless deploy refreshes its baked-in "today" hourly instead of never.
export const revalidate = 3600;

export default async function CalendarPage() {
  const now = new Date();
  const [data, calendar, zone] = await Promise.all([getDashboardData(), getCalendarEventsLive(now), savedZone()]);

  return (
    <AppShell data={data}>
      <PageHeading>Calendar</PageHeading>
      {calendar.unavailable ? (
        <DataUnavailable what="the calendar" />
      ) : (calendar.source === 'live' && calendar.events.length === 0) || (calendar.source === 'sample' && data.mode !== 'demo') ? (
        // Solo has no synced calendar: the sample set (made-up dates) is shown on the demo tour only.
        <NothingSyncedYet what="upcoming events" />
      ) : (
        <CalendarView
          signals={data.signals}
          ownSymbols={data.mode === 'demo' ? undefined : [...data.portfolio, ...data.watchlist].map((item) => item.symbol)}
          solo={data.mode === 'solo'}
          events={calendar.events}
          source={calendar.source}
          updatedAt={calendar.updatedAt}
          todayIso={localDayIso(now, zone)}
        />
      )}
    </AppShell>
  );
}
