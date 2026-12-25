import { AppShell } from '@/components/AppShell';
import { Notice } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { CalendarView } from '@/components/calendar/CalendarView';
import { CalendarNotRead } from '@/components/calendar/CalendarNotRead';
import { eventInZone } from '@/components/calendar/event-time';
import { NothingSyncedYet } from '@/components/DataUnavailable';
import { CALENDAR_NOT_READ, calendarLastReadLine, SOLO_NO_CALENDAR, SOLO_NO_CALENDAR_LINE, daysUntil, marketDays } from '@/lib/calendar';
import { getCalendarEventsLive } from '@/lib/calendar-live';
import { CALENDAR_WINDOW_DAYS, officialCalendarEvents, officialDatesCover, withOfficialDates } from '@/lib/economy/calendar-dates';
import { getDashboardData } from '@/lib/data';
import { knownGroupName } from '@/lib/group-names';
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

  const today = localDayIso(now, zone);
  // The ABS and RBA dates held in code go by Sydney's day, where they are announced.
  const sydneyToday = localDayIso(now, DEFAULT_DAY_ZONE);
  // Placed on the reader's own day, as the list places them, so the page never promises a date the list leaves out.
  const held = officialCalendarEvents(sydneyToday).filter((event) => {
    const days = daysUntil(eventInZone(event, zone ?? DEFAULT_DAY_ZONE).event.date, new Date(`${today}T00:00:00Z`));
    return days >= 0 && days < CALENDAR_WINDOW_DAYS;
  });
  const lastRead = calendar.unavailable ? calendarLastReadLine(calendar.lastReadAt, now, zone) : null;
  const view = (partial: boolean) => (
    <CalendarView
      signals={data.signals}
      names={Object.fromEntries((data.tickers ?? []).map((ticker) => [ticker.symbol, { company: ticker.companyName, group: knownGroupName(ticker.category) }]))}
      ownSymbols={data.mode === 'demo' ? undefined : [...(data.portfolio ?? []), ...(data.watchlist ?? [])].map((item) => item.symbol)}
      holdingSymbols={data.mode === 'demo' ? undefined : data.portfolio?.map((item) => item.symbol)}
      watchSymbols={data.mode === 'demo' ? undefined : data.watchlist?.map((item) => item.symbol)}
      zone={zone ?? DEFAULT_DAY_ZONE}
      solo={data.mode === 'solo'}
      // The demo tour's dates are made up, so no real one is mixed in.
      events={calendar.source === 'live' ? withOfficialDates(calendar.events, sydneyToday) : calendar.events}
      source={calendar.source}
      updatedAt={calendar.updatedAt}
      todayIso={today}
      marketToday={marketDays(now)}
      partial={partial}
      economyCovered={officialDatesCover(sydneyToday)}
    />
  );

  return (
    <AppShell data={data}>
      <div className="grid min-w-0 grid-cols-1 gap-[12px] pb-28 xl:pb-6">
        <PageHeader title="Calendar" sub="What is coming, by date" backHref="/" />
        {calendar.unavailable ? (
          <>
            {lastRead ? (
              // Solo could not load main's calendar: said as a failed read, with when it last loaded. No made-up dates stand in.
              <section aria-label="Calendar" className="mx-auto w-full max-w-xl" data-calendar-unread>
                <Notice kind="trouble" headline={CALENDAR_NOT_READ} lines={[lastRead, ...(held.length ? ['Only the ABS and RBA dates Lyra holds are below.'] : [])]} />
              </section>
            ) : (
              // The render's own failed read, with its full-width Try again.
              <CalendarNotRead held={held.length > 0} />
            )}
            {held.length > 0 && view(true)}
          </>
        ) : calendar.source === 'sample' && data.mode === 'solo' ? (
          // Solo cannot read the calendar at all: not "nothing synced", not a failed read. The sample set is the demo tour's only.
          <section aria-label="Calendar" className="mx-auto w-full max-w-xl" data-solo-calendar>
            <Notice headline={SOLO_NO_CALENDAR} lines={[SOLO_NO_CALENDAR_LINE]} />
          </section>
        ) : calendar.source === 'sample' && data.mode !== 'demo' ? (
          // The sample set (made-up dates) is shown on the demo tour only.
          <NothingSyncedYet what="upcoming events" />
        ) : calendar.source === 'live' && calendar.events.length === 0 ? (
          // A read with no rows: the held ABS and RBA dates, when one is due, under a line saying the rest has not synced.
          held.length > 0 ? (
            <>
              <Notice headline="No company dates have synced yet." lines={['Only the ABS and RBA dates Lyra holds are below.']} />
              {view(true)}
            </>
          ) : <NothingSyncedYet what="upcoming events" />
        ) : view(false)}
      </div>
    </AppShell>
  );
}
