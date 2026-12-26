import { bookFor } from '@/lib/updates/book';
import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { LiveWire } from '@/components/LiveWire';
import { getDashboardData } from '@/lib/data';
import { buildLiveWire, type FeedKind } from '@/lib/feed';
import { getIntelligenceLive } from '@/lib/intelligence-live';
import { getCalendarEventsLive } from '@/lib/calendar-live';
import { MarketEvents } from './MarketEvents';
import { readMarketEvents } from './market-events';
import { eventInZone } from '@/components/calendar/event-time';
import type { CalendarNames } from '@/components/calendar/words';
import { marketDays, namesItsCompany } from '@/lib/calendar';
import { companyLine, knownGroupName } from '@/lib/group-names';
import { DEFAULT_DAY_ZONE, localDayIso } from '@/lib/local-day';
import { savedZone } from '@/lib/local-day-server';

export const metadata = { title: 'Latest news' };

export default async function WirePage() {
  const [data, intel, calendar, marketEvents, zone] = await Promise.all([
    getDashboardData(),
    getIntelligenceLive(),
    getCalendarEventsLive(),
    readMarketEvents(),
    savedZone(),
  ]);
  // Sample rows render ONLY on the demo tour (standing honesty rule): a live/solo wire
  // whose news or calendar degraded to the bundled sample carries those streams empty
  // rather than tagged-but-fabricated. The per-item "· sample" tagging in buildLiveWire
  // stays as the second line of defence for the demo tour itself.
  const isDemoTour = data.mode === 'demo';
  const wireNews = intel.source === 'live' || isDemoTour ? intel.feed : [];
  const now = new Date();
  const today = localDayIso(now, zone);
  const listed = new Map((data.tickers ?? []).map((ticker) => [ticker.symbol.toUpperCase(), ticker]));
  const clocks = new Map<string, string | null>();
  const wireEvents = (calendar.source === 'live' || isDemoTour ? calendar.events : []).map((stored) => {
    const { event, time } = eventInZone(stored, zone ?? DEFAULT_DAY_ZONE);
    clocks.set(event.id, time);
    const symbol = event.ticker?.toUpperCase();
    if (!symbol || event.title.toUpperCase() !== `${symbol} EARNINGS`) return event;
    const company = listed.get(symbol)?.companyName?.trim();
    return company && company.toUpperCase() !== symbol ? { ...event, title: `${company} earnings` } : event;
  });
  const wire = buildLiveWire(
    data.signalChanges,
    wireNews,
    wireEvents,
    intel.source === 'sample',
    calendar.source === 'sample',
    data.generatedFrom !== 'supabase',
    isDemoTour,
    today,
  );
  const items = wire.map((item) => {
    const ticker = item.ticker ? listed.get(item.ticker.toUpperCase()) : undefined;
    return {
      ...item,
      ...(ticker && { who: companyLine(ticker.companyName === ticker.symbol ? null : ticker.companyName, knownGroupName(ticker.category)) }),
      ...(item.event && { clock: clocks.get(item.event.id) }),
    };
  });
  const dated = items.flatMap((item) => (item.event ? [item.event] : []));
  const known = new Set(listed.keys());
  const scanned = (data.signals ?? []).filter((signal) => dated.some((event) => event.ticker === signal.symbol));
  // Each dated name's company and group, as /calendar gives an opened event: the scan's own company, then the listed one with its group.
  const companies: Record<string, CalendarNames[string]> = {};
  for (const signal of scanned) companies[signal.symbol] = { company: signal.companyName };
  for (const event of dated) {
    const ticker = event.ticker ? listed.get(event.ticker.toUpperCase()) : undefined;
    if (event.ticker && ticker) companies[event.ticker] = { company: ticker.companyName, group: knownGroupName(ticker.category) };
  }

  // A read that failed leaves the same empty list as a quiet day; the wire has to be told which.
  const unread: FeedKind[] = [
    ...(data.unavailable ? (['signal'] as const) : []),
    ...(intel.source === 'unavailable' ? (['news'] as const) : []),
    ...(calendar.unavailable ? (['event'] as const) : []),
  ];

  return (
    <AppShell data={data}>
      <div className="mb-3"><PageHeader title="Latest news" sub="Signal changes, headlines and events, newest first" /></div>
      <div className="pb-28 xl:pb-6">
        <LiveWire
          book={bookFor(data)}
          items={items}
          solo={data.mode === 'solo'}
          unread={unread}
          unlisted={dated.flatMap((event) => (event.ticker && !namesItsCompany(event, known) ? [event.ticker] : []))}
          signals={scanned}
          companies={companies}
          held={data.mode === 'demo' ? undefined : data.portfolio?.map((holding) => holding.symbol)}
          watched={data.mode === 'demo' ? undefined : data.watchlist?.map((row) => row.symbol)}
          zone={zone ?? DEFAULT_DAY_ZONE}
          todayIso={today}
          marketToday={marketDays(now)}
          newsReadAt={intel.updatedAt}
        >
          <MarketEvents read={marketEvents} />
        </LiveWire>
      </div>
    </AppShell>
  );
}
