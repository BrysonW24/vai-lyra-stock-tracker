import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { ScanCoverageLine } from '@/components/ScanCoverageLine';
import { TickerLogo } from '@/components/TickerLogo';
import { ListCard, Notice, PlainRow, SourceLine } from '@/components/ScreenKit';
import { SaveButton } from '@/components/research/SaveButton';
import { ShareButton } from '@/components/native/ShareButton';
import { TickerChartView } from '@/components/TickerChartView';
import { MoreRow } from '@/components/tickers/MoreRow';
import { NextCatalyst, earningsLine } from '@/components/tickers/TickerInsightsPanel';
import { TickerFundamentals } from '@/components/tickers/TickerFundamentals';
import { InsiderFilingsPanel } from '@/components/tickers/InsiderFilingsPanel';
import { ResearchSummary } from '@/components/tickers/ResearchSummary';
import { TickerMonthPrice } from '@/components/tickers/TickerMonthPrice';
import { OutcomeHistoryPanel } from '@/components/tickers/OutcomeHistoryPanel';
import { getDashboardData } from '@/lib/data';
import { getCalendarEventsLive } from '@/lib/calendar-live';
import { getInsiderFilings } from '@/lib/emerging-winner/insider-filings';
import { getTickerFundamentals } from '@/lib/fundamentals-live';
import { isRetired } from '@/lib/retired-symbols';
import { EODHD_ASX_SOURCE, readAsxFundamentals } from '@/lib/market/eodhd-asx';
import { lookupMarketQuote } from '@/lib/market/quote';
import { scoredOfListed } from '@/lib/scan-coverage';
import { isKnown, NO_SCORE_YET } from '@/lib/score-words';
import { didNotLoadHeadline, openPanels } from '@/lib/ticker-more';
import type { DailyPriceSeries } from '@/lib/live-signals';

interface MorePageProps {
  params: Promise<{ symbol: string }>;
  searchParams: Promise<{ open?: string; view?: string }>;
}

export async function generateMetadata({ params }: MorePageProps) {
  const { symbol } = await params;
  return { title: `More about ${decodeURIComponent(symbol).toUpperCase()}` };
}

/** Where the figures on this screen come from, said once at the foot. */
const SOURCES = 'Yahoo Finance, Finnhub and SEC EDGAR';

function BackToName({ symbol }: { symbol: string }) {
  return (
    <Link href={`/tickers/${encodeURIComponent(symbol)}`} prefetch={false} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-blue-info">
      <ArrowLeft aria-hidden size={16} strokeWidth={1.75} />
      Back to {symbol}
    </Link>
  );
}

/**
 * More about a name: the research Lyra holds beyond the ticker page's score, one row each, none open until
 * asked (mockups/ticker-more.html, approved 18 Dec 2026). A row opens its own panel with that panel's own
 * words, figures, source line and loading, empty and failed states. News and the setup read stay on the ticker page.
 */
export default async function TickerMorePage({ params, searchParams }: MorePageProps) {
  const { symbol: raw } = await params;
  const { open: openParam, view } = await searchParams;
  const symbol = decodeURIComponent(raw).toUpperCase();
  const open = openPanels(openParam, view);
  const history: { series?: DailyPriceSeries } = {};
  const [data, calendar] = await Promise.all([
    getDashboardData({ symbol, receive: (series) => { history.series = series; } }),
    getCalendarEventsLive().catch(() => null),
  ]);
  const signal = data.signals.find((candidate) => candidate.symbol.toUpperCase() === symbol);
  const retired = (data.retiredSymbols?.includes(symbol) ?? false) || (await isRetired(symbol));

  // A name Lyra lists but does not score: what is stored about it, and the names it does score.
  if (!signal || retired) {
    const quote = retired ? null : await lookupMarketQuote(symbol).catch(() => null);
    const asxClose = quote?.valid && quote.source === EODHD_ASX_SOURCE ? quote : null;
    const basics = asxClose ? await readAsxFundamentals(asxClose.symbol) : null;
    const scored = data.latestRun?.coverage?.scored;
    const listed = data.latestRun?.coverage?.listed;
    const names = data.signals.slice(0, 6);
    return (
      <AppShell data={data}>
        <div className="mx-auto max-w-2xl space-y-3 px-3 pb-28 pt-2">
          <BackToName symbol={symbol} />
          <h1 className="break-words text-[20px] font-bold leading-[1.15] tracking-[-0.01em] text-ink">More about {symbol}</h1>
          <p className="text-sm text-ink-3">{retired ? `Lyra no longer covers ${symbol}, so nothing is stored to show.` : `Lyra does not score ${symbol}, so little is stored.`}</p>
          {basics ? (
            <ListCard title="The company" titleLook="label">
              {basics.sector ? <PlainRow name="Sector" value={basics.sector} /> : null}
              {basics.industry ? <PlainRow name="Industry" value={basics.industry} /> : null}
              {basics.trailingPE !== null ? <PlainRow name="Trailing P/E" value={`${basics.trailingPE.toFixed(1)}x`} /> : null}
            </ListCard>
          ) : null}
          {names.length > 0 ? (
            <ListCard title="Names Lyra scores now" titleLook="label">
              {names.map((s) => (
                <PlainRow key={s.symbol} name={s.symbol} second={s.companyName} href={`/tickers/${s.symbol}`} chevron />
              ))}
              <PlainRow name="See the full radar" second={scored != null && listed ? scoredOfListed(scored, listed) : undefined} href="/radar" chevron />
            </ListCard>
          ) : null}
          <SourceLine source={basics ? 'Company basics: EODHD, ASX' : undefined} />
          <ScanCoverageLine data={data} />
        </div>
      </AppShell>
    );
  }

  const ticker = data.tickers.find((candidate) => candidate.symbol.toUpperCase() === symbol);
  const watch = data.watchlist.find((row) => row.symbol.toUpperCase() === signal.symbol.toUpperCase());
  const events = calendar?.events ?? [];
  const eventsSource = !calendar || calendar.unavailable ? 'unavailable' : calendar.source;
  const solo = data.mode === 'solo';

  // Only a panel that is open is read; a read that failed is said to have failed, never shown as empty.
  const insider = open.includes('insider') ? await getInsiderFilings(signal.symbol) : null;
  const figures = open.includes('figures') ? await getTickerFundamentals(signal.symbol) : null;
  const insiderFailed = insider?.status === 'unavailable';
  const figuresFailed = figures?.status === 'unavailable';
  const failed = [figuresFailed ? 'Company figures' : null, insiderFailed ? 'insider trades' : null].filter((name): name is string => name !== null);

  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-2xl space-y-3 px-3 pb-28 pt-2 xl:pb-6">
        <BackToName symbol={signal.symbol} />
        <div className="flex items-center gap-[12px]" data-testid="more-who">
          <TickerLogo symbol={signal.symbol} companyName={signal.companyName} size={44} />
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-[20px] font-bold leading-[1.15] tracking-[-0.01em] text-ink">More about {signal.symbol}</h1>
            <p className="break-words text-[14px] text-ink-3">{signal.companyName}</p>
          </div>
        </div>
        {failed.length > 0 ? (
          <Notice
            kind="trouble"
            headline={didNotLoadHeadline(failed.length)}
            lines={[`${failed.join(' and ').replace(/^./, (c) => c.toUpperCase())} ${failed.length === 1 ? 'is' : 'are'} missing, not empty.`]}
          />
        ) : null}
        <div className="flex flex-wrap items-center gap-2" data-testid="ticker-save-share">
          <SaveButton symbol={signal.symbol} label={signal.companyName} score={signal.score ?? undefined} price={signal.close} />
          <ShareButton
            title={`${signal.symbol} on Lyra`}
            text={`${signal.symbol} (${signal.companyName}) - Lyra oversold-recovery signal, ${isKnown(signal.score) ? `score ${signal.score}` : NO_SCORE_YET}`}
            url={`/tickers/${encodeURIComponent(signal.symbol)}`}
          />
        </div>

        <section aria-label="Coming up" className="terminal-panel rounded-panel px-4">
          <h2 className="-mx-4 px-[16px] pb-[4px] pt-[12px] text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">Coming up</h2>
          <ul>
            <MoreRow id="earnings" name="Next earnings" line={earningsLine(signal.symbol, events, eventsSource, data.mode)} symbol={signal.symbol} open={open} view={view} tone={eventsSource === 'unavailable' ? 'trouble' : 'flat'}>
              <NextCatalyst symbol={signal.symbol} events={events} eventsSource={eventsSource} pageMode={data.mode} />
            </MoreRow>
          </ul>
        </section>

        <section aria-label="The company" className="terminal-panel rounded-panel px-4">
          <h2 className="-mx-4 px-[16px] pb-[4px] pt-[12px] text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">The company</h2>
          <ul>
            <MoreRow id="figures" name="Company figures" line={figuresFailed ? 'Did not load' : 'Reported figures, from the nightly read'} tone={figuresFailed ? 'trouble' : 'flat'} symbol={signal.symbol} open={open} view={view}>
              <TickerFundamentals symbol={signal.symbol} />
            </MoreRow>
            <MoreRow id="insider" name="Insider trades" line={insiderFailed ? 'Did not load' : 'Open-market trades in the last 90 days'} tone={insiderFailed ? 'trouble' : 'flat'} symbol={signal.symbol} open={open} view={view}>
              {insider ? <InsiderFilingsPanel read={insider} /> : null}
            </MoreRow>
            <MoreRow id="research" name="Research summary" line="Written when you ask, with sources" symbol={signal.symbol} open={open} view={view}>
              <ResearchSummary symbol={signal.symbol} />
            </MoreRow>
          </ul>
        </section>

        <section aria-label="History" className="terminal-panel rounded-panel px-4">
          <h2 className="-mx-4 px-[16px] pb-[4px] pt-[12px] text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">History</h2>
          <ul>
            <MoreRow id="chart" name="Chart with indicators" line="Bollinger bands, RSI, MACD" symbol={signal.symbol} open={open} view={view}>
              <TickerChartView
                symbol={signal.symbol}
                exchange={ticker?.exchange ?? null}
                active={ticker?.isActive}
                companyName={signal.companyName}
                fullSetup={view === 'setup'}
              />
            </MoreRow>
            <MoreRow id="prices" name="Daily prices as a table" line="The last month" symbol={signal.symbol} open={open} view={view}>
              <TickerMonthPrice
                symbol={signal.symbol}
                series={history.series}
                solo={solo}
                accountLevel={data.mode === 'supabase' && watch && !watch.levelUnchecked ? watch.targetBuyZone ?? undefined : undefined}
                accountLevelNote={data.mode === 'supabase' ? watch?.levelNote : undefined}
              />
            </MoreRow>
            <MoreRow id="outcomes" name="Past similar setups" line="How watch-band signals turned out" symbol={signal.symbol} open={open} view={view}>
              <OutcomeHistoryPanel signalType={signal.signalType} signalStatus={signal.status} />
            </MoreRow>
          </ul>
        </section>

        <SourceLine source={SOURCES} />
        <ScanCoverageLine data={data} />
      </div>
    </AppShell>
  );
}
