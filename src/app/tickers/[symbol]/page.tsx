import { TickerMonthPrice } from '@/components/tickers/TickerMonthPrice';
import { ScanCoverageLine } from '@/components/ScanCoverageLine';
import type { DailyPriceSeries } from '@/lib/live-signals';
import { AppShell } from '@/components/AppShell';
import { TickerDetail } from '@/components/TickerDetail';
import { TickerChartView } from '@/components/TickerChartView';
import { TickerNotScanned } from '@/components/TickerNotScanned';
import { ResearchSummary } from '@/components/tickers/ResearchSummary';
import { TickerFundamentals } from '@/components/tickers/TickerFundamentals';
import { YourBookOnName } from '@/components/YourBookOnName';
import { TwinCaptureBeacon } from '@/components/twin/TwinCaptureBeacon';
import { getDashboardData } from '@/lib/data';
import { getIntelligenceLive } from '@/lib/intelligence-live';
import { getCalendarEventsLive } from '@/lib/calendar-live';
import { getInsiderFilings } from '@/lib/emerging-winner/insider-filings';
import { InsiderFilingsPanel } from '@/components/tickers/InsiderFilingsPanel';
import { isRetired } from '@/lib/retired-symbols';
import { EODHD_ASX_SOURCE, readAsxFundamentals } from '@/lib/market/eodhd-asx';
import { lookupMarketQuote } from '@/lib/market/quote';

interface TickerPageProps {
  params: Promise<{
    symbol: string;
  }>;
  searchParams: Promise<{ view?: string }>;
}

/** The tab is named for the stock: "NVDA · Lyra". */
export async function generateMetadata({ params }: TickerPageProps) {
  const { symbol } = await params;
  return { title: decodeURIComponent(symbol).toUpperCase() };
}

export default async function TickerPage({ params, searchParams }: TickerPageProps) {
  const { symbol } = await params;
  const { view } = await searchParams;
  const history: { series?: DailyPriceSeries } = {};
  const [data, intel, calendar] = await Promise.all([
    getDashboardData({ symbol: symbol.toUpperCase(), receive: (series) => { history.series = series; } }),
    getIntelligenceLive().catch(() => null),
    getCalendarEventsLive().catch(() => null),
  ]);
  const signal = data.signals.find((candidate) => candidate.symbol.toLowerCase() === symbol.toLowerCase());

  // Not a bare 404: a name the user typed but Lyra has not scanned gets an honest destination -
  // "not in the current scan set", plus the names it IS covering - rather than a dead end
  // (the 2026-07-27 audit V3 fix for the autocomplete -> 404 flow).
  // isRetired also knows the names retired by hand, which is all a copy with no database has.
  const retired = (data.retiredSymbols?.includes(symbol.toUpperCase()) ?? false) || (await isRetired(symbol));
  if (!signal || retired) {
    const quote = retired ? null : await lookupMarketQuote(symbol).catch(() => null);
    const asxClose = quote?.valid && quote.source === EODHD_ASX_SOURCE ? quote : null;
    const asxFundamentals = asxClose ? await readAsxFundamentals(asxClose.symbol) : null;
    const priceRead = quote?.valid && quote.price != null && !asxClose
      ? { valid: true, price: quote.price, currency: quote.currency, name: quote.name, asOf: quote.asOf, sessionDate: quote.sessionDate, source: quote.source }
      : { valid: false };
    return (
      <AppShell data={data}>
        <TickerNotScanned
          symbol={symbol}
          retired={retired}
          asxClose={asxClose}
          asxFundamentals={asxFundamentals}
          accountLots={(data.portfolio ?? []).filter((row) => row.symbol.toUpperCase() === symbol.toUpperCase()).map((row) => ({ quantity: row.quantity, averagePrice: row.averagePrice }))}
          scannedCount={data.latestRun?.coverage?.scored}
          listedCount={data.latestRun?.coverage?.listed}
          priceRead={priceRead}
          examples={data.signals.slice(0, 6).map((s) => ({ symbol: s.symbol, companyName: s.companyName }))}
        />
        {/* How much the scan covered: a footnote under the page, never a line above the name. */}
        <ScanCoverageLine data={data} className="mx-auto max-w-2xl px-3 pb-3" />
      </AppShell>
    );
  }

  const insiderFilings = await getInsiderFilings(signal.symbol);
  const ticker = data.tickers.find((candidate) => candidate.symbol.toLowerCase() === symbol.toLowerCase());
  const exchange = ticker?.exchange === 'NYSE' ? 'NYSE' : 'NASDAQ';
  const watch = data.watchlist.find((row) => row.symbol.toUpperCase() === signal.symbol.toUpperCase());

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <TwinCaptureBeacon eventType="ticker_open" entityType="ticker" entityId={signal.symbol} meta={{ stage: signal.status }} />
        <TickerDetail
          signal={signal}
          watching={Boolean(watch)}
          book={
            <YourBookOnName
              symbol={signal.symbol}
              mode={data.mode}
              heldLots={data.portfolio.filter((h) => h.symbol.toUpperCase() === signal.symbol.toUpperCase()).length}
              watching={Boolean(watch)}
            />
          }
          chart={
            <>
              <TickerMonthPrice
                symbol={signal.symbol}
                series={history.series}
                solo={data.mode === 'solo'}
                accountLevel={data.mode === 'supabase' && watch && !watch.levelUnchecked ? watch.targetBuyZone ?? undefined : undefined}
                accountLevelNote={data.mode === 'supabase' ? watch?.levelNote : undefined}
              />
              <TickerChartView
                symbol={signal.symbol}
                exchange={exchange}
                companyName={signal.companyName}
                fullSetup={view === 'setup'}
              />
            </>
          }
          intel={{
            news: intel?.feed ?? [],
            newsSource: intel?.source ?? 'unavailable',
            events: calendar?.events ?? [],
            // Hidden, not drawn as "no events", when the calendar could not be read.
            eventsSource: !calendar || calendar.unavailable ? 'unavailable' : calendar.source,
            pageMode: data.mode,
          }}
          more={
            <>
              {/* The company behind the chart, from the nightly fundamentals read, with its source and date (row 631). */}
              <TickerFundamentals symbol={signal.symbol} />
              <InsiderFilingsPanel read={insiderFilings} />
              <ResearchSummary symbol={signal.symbol} />
            </>
          }
        />
        {/* How much the scan covered: a footnote under the page, never a line above the name. */}
        <ScanCoverageLine data={data} />
      </div>
    </AppShell>
  );
}
