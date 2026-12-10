import { AppShell } from '@/components/AppShell';
import { TickerDetail } from '@/components/TickerDetail';
import { TickerChartView } from '@/components/TickerChartView';
import { TickerNotScanned } from '@/components/TickerNotScanned';
import { TwinCaptureBeacon } from '@/components/twin/TwinCaptureBeacon';
import { getDashboardData } from '@/lib/data';
import { getIntelligenceLive } from '@/lib/intelligence-live';
import { getCalendarEventsLive } from '@/lib/calendar-live';
import { foldHolding } from '@/components/tickers/YourPosition';
import { isRetired } from '@/lib/retired-symbols';

interface TickerPageProps {
  params: Promise<{
    symbol: string;
  }>;
  searchParams: Promise<{ view?: string }>;
}

function ruleFor(data: Awaited<ReturnType<typeof getDashboardData>>, symbol: string) {
  const w = data.watchlist.find((x) => x.symbol.toUpperCase() === symbol.toUpperCase());
  if (!w) return null;
  return {
    scoreAt: Number.isFinite(w.targetSignalScore) ? w.targetSignalScore : null,
    priceAt: w.targetBuyZone !== null && Number.isFinite(w.targetBuyZone) ? w.targetBuyZone : null,
  };
}

export default async function TickerPage({ params, searchParams }: TickerPageProps) {
  const { symbol } = await params;
  const { view } = await searchParams;
  const [data, intel, calendar] = await Promise.all([
    getDashboardData(),
    getIntelligenceLive(),
    getCalendarEventsLive(),
  ]);
  const signal = data.signals.find((candidate) => candidate.symbol.toLowerCase() === symbol.toLowerCase());

  // Not a bare 404: a name the user typed but Lyra has not scanned gets an honest destination -
  // "not in the current scan set", plus the names it IS covering - rather than a dead end
  // (the 2026-07-27 audit V3 fix for the autocomplete -> 404 flow).
  // isRetired also knows the names retired by hand, which is all a copy with no database has.
  const retired = (data.retiredSymbols?.includes(symbol.toUpperCase()) ?? false) || (await isRetired(symbol));
  if (!signal || retired) {
    return (
      <AppShell data={data}>
        <TickerNotScanned
          symbol={symbol}
          retired={retired}
          scannedCount={data.signals.length}
          examples={data.signals.slice(0, 6).map((s) => ({ symbol: s.symbol, companyName: s.companyName }))}
        />
      </AppShell>
    );
  }

  const ticker = data.tickers.find((candidate) => candidate.symbol.toLowerCase() === symbol.toLowerCase());
  const exchange = ticker?.exchange === 'NYSE' ? 'NYSE' : 'NASDAQ';

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <TwinCaptureBeacon eventType="ticker_open" entityType="ticker" entityId={signal.symbol} meta={{ stage: signal.status }} />
        <TickerDetail
          signal={signal}
          held={foldHolding(data.portfolio, signal.symbol)}
          rule={ruleFor(data, signal.symbol)}
          chart={
            <TickerChartView
            symbol={signal.symbol}
            exchange={exchange}
            companyName={signal.companyName}
            fullSetup={view === 'setup'}
        />
          }
          intel={{
            news: intel.feed,
            newsSource: intel.source,
            events: calendar.events,
            // Hidden, not drawn as "no events", when the calendar could not be read.
            eventsSource: calendar.unavailable ? 'sample' : calendar.source,
            pageMode: data.mode,
          }}
        />
      </div>
    </AppShell>
  );
}
