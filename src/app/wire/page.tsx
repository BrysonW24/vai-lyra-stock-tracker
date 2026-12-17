import { bookFor } from '@/lib/updates/book';
import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { LiveWire } from '@/components/LiveWire';
import { DataUnavailable } from '@/components/DataUnavailable';
import { getDashboardData } from '@/lib/data';
import { buildLiveWire, type FeedKind } from '@/lib/feed';
import { getIntelligenceLive } from '@/lib/intelligence-live';
import { getCalendarEventsLive } from '@/lib/calendar-live';
import { MarketEvents } from './MarketEvents';
import { readMarketEvents } from './market-events';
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
  const companies = new Map((data.tickers ?? []).map((ticker) => [ticker.symbol.toUpperCase(), ticker.companyName]));
  const wireEvents = (calendar.source === 'live' || isDemoTour ? calendar.events : []).map((event) => {
    const symbol = event.ticker?.toUpperCase();
    if (!symbol || event.title.toUpperCase() !== `${symbol} EARNINGS`) return event;
    const company = companies.get(symbol)?.trim();
    return company && company.toUpperCase() !== symbol ? { ...event, title: `Earnings for ${company}` } : event;
  });
  const items = buildLiveWire(
    data.signalChanges,
    wireNews,
    wireEvents,
    intel.source === 'sample',
    calendar.source === 'sample',
    data.generatedFrom !== 'supabase',
    isDemoTour,
  );
  // Signal changes are live-derived on a supabase deploy (data.ts no longer substitutes
  // demo rows); on demo/solo datasets the change rows come from the bundled sample book.
  const hasLiveSignalChanges = data.generatedFrom === 'supabase' && data.signalChanges.length > 0;

  // A read that failed leaves the same empty list as a quiet day; the wire has to be told which.
  const unread: FeedKind[] = [
    ...(data.unavailable ? (['signal'] as const) : []),
    ...(intel.source === 'unavailable' ? (['news'] as const) : []),
    ...(calendar.unavailable ? (['event'] as const) : []),
  ];

  return (
    <AppShell data={data}>
      <div className="mb-3"><PageHeader title="Latest news" sub="Signal changes and headlines, newest first" /></div>
      <div className="space-y-3 pb-28 xl:pb-6">
        {intel.source === 'unavailable' && <DataUnavailable what="the news" />}
        <LiveWire book={bookFor(data)} items={items} intelligenceIsSample={intel.source === 'sample'} hasLiveSignalChanges={hasLiveSignalChanges} solo={data.mode === 'solo'} unread={unread} zone={zone ?? DEFAULT_DAY_ZONE} todayIso={localDayIso(new Date(), zone)} />
        <MarketEvents read={marketEvents} />
      </div>
    </AppShell>
  );
}
