import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { CalendarView } from '@/components/calendar/CalendarView';
import { DataUnavailable, NothingSyncedYet } from '@/components/DataUnavailable';
import { getCalendarEventsLive } from '@/lib/calendar-live';
import { getDashboardData } from '@/lib/data';
import { DEFAULT_DAY_ZONE, localDayIso } from '@/lib/local-day';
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
      <div className="grid min-w-0 grid-cols-1 gap-[12px] pb-28 xl:pb-6">
        <PageHeader title="Calendar" sub="What is coming, by date" />
        {calendar.unavailable ? (
          <>
            <DataUnavailable what="the calendar" />
            <form action="/calendar" method="get"><button type="submit" className="inline-flex min-h-11 items-center justify-center text-body font-medium text-blue-info">Try again</button></form>
          </>
        ) : (calendar.source === 'live' && calendar.events.length === 0) || (calendar.source === 'sample' && data.mode !== 'demo') ? (
          // Solo has no synced calendar: the sample set (made-up dates) is shown on the demo tour only.
          <NothingSyncedYet what="upcoming events" />
        ) : (
          <CalendarView
            signals={data.signals}
            ownSymbols={data.mode === 'demo' ? undefined : [...(data.portfolio ?? []), ...(data.watchlist ?? [])].map((item) => item.symbol)}
            holdingSymbols={data.mode === 'demo' ? undefined : data.portfolio?.map((item) => item.symbol)}
            watchSymbols={data.mode === 'demo' ? undefined : data.watchlist?.map((item) => item.symbol)}
            zone={zone ?? DEFAULT_DAY_ZONE}
            solo={data.mode === 'solo'}
            events={calendar.events}
            source={calendar.source}
            updatedAt={calendar.updatedAt}
            todayIso={localDayIso(now, zone)}
          />
        )}
      </div>
    </AppShell>
  );
}
