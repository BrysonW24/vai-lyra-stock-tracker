import { priceDayOf } from '@/lib/price-as-of';
import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { ListCard, Notice, PlainRow, SourceLine } from '@/components/ScreenKit';
import { LinkChips, PageHeader } from '@/components/ScreenKitForms';
import { SaveButton } from '@/components/research/SaveButton';
import { ShareButton } from '@/components/native/ShareButton';
import { TickerChartView } from '@/components/TickerChartView';
import { MoreRow } from '@/components/tickers/MoreRow';
import { NextCatalyst, earningsLine } from '@/components/tickers/TickerInsightsPanel';
import { FundamentalsPanel } from '@/components/tickers/TickerFundamentals';
import { CompanyHealth } from '@/components/tickers/CompanyHealth';
import { PriceAgainstOthers } from '@/components/tickers/PriceAgainstOthers';
import { InsiderFilingsPanel } from '@/components/tickers/InsiderFilingsPanel';
import { InsiderCount } from '@/components/tickers/InsiderCount';
import { ResearchSummary } from '@/components/tickers/ResearchSummary';
import { TickerPriceChart } from '@/components/tickers/TickerPriceChart';
import { TickerMonthPrice } from '@/components/tickers/TickerMonthPrice';
import { OutcomeHistoryPanel } from '@/components/tickers/OutcomeHistoryPanel';
import { ScoreFiguresPanel, SetupReadPanel } from '@/components/tickers/ScoreDetail';
import { getDashboardData } from '@/lib/data';
import { savedZone } from '@/lib/local-day-server';
import { getCalendarEventsLive } from '@/lib/calendar-live';
import { getInsiderFilings, getInsiderFilingsKept } from '@/lib/emerging-winner/insider-filings';
import { getTickerFundamentals } from '@/lib/fundamentals-live';
import { readDailyScores } from '@/lib/daily-scores';
import { localDayIso } from '@/lib/local-day';
import { isRetired } from '@/lib/retired-symbols';
import { EODHD_ASX_SOURCE, readAsxFundamentals } from '@/lib/market/eodhd-asx';
import { lookupMarketQuote } from '@/lib/market/quote';
import { ofListed } from '@/lib/scan-coverage';
import { isKnown, NO_SCORE_YET } from '@/lib/score-words';
import { dayWords } from '@/lib/track-record';
import { didNotLoadHeadline, figuresLine, insiderLine, openPanels } from '@/lib/ticker-more';
import { readNotice } from '@/lib/ticker-screen';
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

/** The kit's head row, as drawn. Back returns to the ticker page, and is not loaded ahead of a tap: the name may be the reader's own. */
function MoreHead({ symbol, sub }: { symbol: string; sub: string }) {
  return <PageHeader title={`More about ${symbol}`} sub={sub} backHref={`/tickers/${encodeURIComponent(symbol)}`} backPrefetch={false} />;
}

/**
 * More about a name: the research Lyra holds beyond the ticker page's score, one row each, none open until
 * asked (mockups/ticker-more.html, approved 18 Dec 2026). A row opens its own panel with that panel's own
 * words, figures, source line and loading, empty and failed states. News stays on the ticker page. The setup
 * read and the figures behind the score are here, under "The score": the stock page's drawing
 * (mockups/ticker-v3.html, approved 24 Dec 2026) moves them one tap down, behind their own rows.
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
    // The company's own name under the heading, as drawn; without one, the line says why so little is here.
    const known = data.tickers.find((candidate) => candidate.symbol.toUpperCase() === symbol)?.companyName ?? (quote?.valid ? quote.name : null)
      ?? (retired || data.mode !== 'supabase' ? null : (await readDailyScores())?.find((row) => row.symbol === symbol)?.companyName ?? null);
    const company = known && known.toUpperCase() !== symbol ? known : null;
    return (
      <AppShell data={data}>
        <div className="mx-auto max-w-2xl space-y-3 px-3 pb-28 pt-2">
          <MoreHead symbol={symbol} sub={retired ? `Lyra no longer covers ${symbol}, so nothing is stored to show.` : company ?? `Lyra does not score ${symbol}, so little is stored.`} />
          {basics ? (
            <ListCard title="The company" titleLook="label">
              {basics.sector ? <PlainRow tall name="Sector" value={basics.sector} /> : null}
              {basics.industry ? <PlainRow tall name="Industry" value={basics.industry} /> : null}
              {basics.trailingPE !== null ? <PlainRow tall name="Trailing P/E" value={`${basics.trailingPE.toFixed(1)}x`} /> : null}
            </ListCard>
          ) : null}
          {names.length > 0 ? (
            <ListCard title="Names Lyra scores now" titleLook="label">
              <li className="pb-[12px]">
                <LinkChips label="Names Lyra scores now" items={names.map((s) => ({ label: s.symbol, href: `/tickers/${encodeURIComponent(s.symbol)}` }))} />
              </li>
              <PlainRow tall name="See the full radar" second={scored != null && listed ? ofListed(scored, listed) : undefined} href="/radar" chevron />
            </ListCard>
          ) : null}
          <SourceLine source={basics ? `Company basics: EODHD, ASX, read ${dayWords(localDayIso(new Date(basics.readAt)))}` : undefined} />
        </div>
      </AppShell>
    );
  }

  const ticker = data.tickers.find((candidate) => candidate.symbol.toUpperCase() === symbol);
  const watch = data.watchlist.find((row) => row.symbol.toUpperCase() === signal.symbol.toUpperCase());
  const events = calendar?.events ?? [];
  const eventsSource = !calendar || calendar.unavailable ? 'unavailable' : calendar.source;
  const solo = data.mode === 'solo';

  // The rows name what they hold, as the render draws them. Company figures are one stored row, so they are always
  // read. A closed insider row counts the trades from what is already known (the scan's read, or SEC EDGAR's last read
  // kept). When nothing is, the row draws its plain line and the count follows once SEC answers, so the page never waits.
  // A read that failed is said to have failed, never shown as empty.
  const [insider, figures, zone] = await Promise.all([
    open.includes('insider') ? getInsiderFilings(signal.symbol) : getInsiderFilingsKept(signal.symbol),
    getTickerFundamentals(signal.symbol),
    savedZone(),
  ]);
  // The reader's own day, so a coming report is never counted from the server's.
  const clock = { now: new Date(), zone };
  const insiderFailed = insider?.status === 'unavailable';
  const figuresFailed = figures.status === 'unavailable';
  const failed = [figuresFailed ? 'Company figures' : null, insiderFailed ? 'insider trades' : null].filter((name): name is string => name !== null);
  // The score's two rows moved here from the stock page, where they sat under its red notice. An open row prints the
  // score and its figures, so the same notice comes with them: the live read failed, or the prices are out of date.
  const scoreNotice = open.includes('read') || open.includes('metrics') ? readNotice(signal, data.mode) : null;

  return (
    <AppShell data={data}>
      {/* The render's phone order is the DOM order: who (with Back), Save and Share, coming up, the company, the score, history, the source
          line. On a laptop each takes its place in the render's columns: who, coming up, the company and the score on the left;
          Save and Share, history and the source line on the right. Coming up and the company span the left column's
          last two rows (the last one stretches), so the source line sits right under history. */}
      <div
        className="mx-auto grid max-w-2xl gap-[12px] px-3 pb-28 pt-2 xl:pb-6 lg:max-w-none lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:grid-rows-[auto_auto_1fr] lg:items-start lg:gap-x-[16px]"
        data-testid="more-screen"
      >
        <div className="grid min-w-0 gap-[12px] lg:col-start-1 lg:row-start-1" data-testid="more-who">
          <MoreHead symbol={signal.symbol} sub={signal.companyName} />
          {failed.length > 0 ? (
            <Notice
              kind="trouble"
              headline={didNotLoadHeadline(failed.length)}
              lines={[`${failed.join(' and ').replace(/^./, (c) => c.toUpperCase())} ${failed.length === 1 ? 'is' : 'are'} missing, not empty.`]}
            />
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:col-start-2 lg:row-start-1" data-testid="ticker-save-share">
          <SaveButton symbol={signal.symbol} label={signal.companyName} score={signal.score ?? undefined} price={signal.close}
            priceDay={priceDayOf(signal)} priceFinal={signal.priceFinal} scoreDay={signal.scoredDay} />
          <ShareButton
            title={`${signal.symbol} on Lyra`}
            text={`${signal.symbol} (${signal.companyName}) - Lyra oversold-recovery signal, ${isKnown(signal.score) ? `score ${signal.score}` : NO_SCORE_YET}`}
            url={`/tickers/${encodeURIComponent(signal.symbol)}`}
            copyWithoutSheet
          />
        </div>

        <div className="grid min-w-0 gap-[12px] lg:col-start-1 lg:row-span-2 lg:row-start-2">
          <section aria-label="Coming up" className="terminal-panel rounded-panel px-4">
            <h2 className="-mx-4 px-[16px] pb-[4px] pt-[12px] text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">Coming up</h2>
            <ul>
              <MoreRow id="earnings" name="Next earnings" line={earningsLine(signal.symbol, events, eventsSource, data.mode, clock)} symbol={signal.symbol} open={open} view={view} tone={eventsSource === 'unavailable' ? 'trouble' : 'flat'}>
                <NextCatalyst symbol={signal.symbol} events={events} eventsSource={eventsSource} pageMode={data.mode} {...clock} />
              </MoreRow>
            </ul>
          </section>

          <section aria-label="The company" className="terminal-panel rounded-panel px-4">
            <h2 className="-mx-4 px-[16px] pb-[4px] pt-[12px] text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">The company</h2>
            <ul>
              <MoreRow id="figures" name="Company figures" line={figures.status === 'ok' ? `${figuresLine(figures)} · stored ${dayWords(figures.fundamentals.snapshotDate.slice(0, 10))}` : figuresLine(figures)} tone={figuresFailed ? 'trouble' : 'flat'} symbol={signal.symbol} open={open} view={view}>
                <FundamentalsPanel symbol={signal.symbol} read={figures} />
                {/* Read from SEC only once the row is open; it follows the stored figures, so neither waits on the other. */}
                {open.includes('figures') ? (
                  <Suspense fallback={null}>
                    <PriceAgainstOthers symbol={signal.symbol} />
                  </Suspense>
                ) : null}
                {open.includes('figures') ? (
                  <Suspense fallback={<p className="mt-3 text-xs text-ink-3">Reading its annual accounts.</p>}>
                    <CompanyHealth symbol={signal.symbol} />
                  </Suspense>
                ) : null}
              </MoreRow>
              <MoreRow id="insider" name="Insider trades" line={insider || data.mode === 'demo' ? insiderLine(insider, { dated: true }) : <Suspense fallback={insiderLine(null)}><InsiderCount symbol={signal.symbol} /></Suspense>} tone={insiderFailed ? 'trouble' : 'flat'} symbol={signal.symbol} open={open} view={view}>
                {insider ? <InsiderFilingsPanel read={insider} /> : null}
              </MoreRow>
              <MoreRow id="research" name="Research summary" line="Written when you ask, with sources" symbol={signal.symbol} open={open} view={view}>
                <ResearchSummary symbol={signal.symbol} />
              </MoreRow>
            </ul>
          </section>

          {scoreNotice ? (
            <div data-testid="more-score-notice">
              <Notice kind="trouble" headline={scoreNotice.headline} facts={scoreNotice.facts} />
            </div>
          ) : null}
          {/* The stock page's old "More detail" block, whole, as two rows of its own (ticker-v3.html moves it here). */}
          <section aria-label="The score" className="terminal-panel rounded-panel px-4">
            <h2 className="-mx-4 px-[16px] pb-[4px] pt-[12px] text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">The score</h2>
            <ul>
              <MoreRow id="read" name="The setup read" line="What triggered it, what is missing and the risks" symbol={signal.symbol} open={open} view={view}>
                <SetupReadPanel signal={signal} solo={solo} />
              </MoreRow>
              <MoreRow id="metrics" name="The figures behind the score" line="RSI, MACD, moving averages and the change since yesterday" symbol={signal.symbol} open={open} view={view}>
                <ScoreFiguresPanel signal={signal} mode={data.mode} />
              </MoreRow>
            </ul>
          </section>
        </div>

        <section aria-label="History" className="terminal-panel rounded-panel px-4 lg:col-start-2 lg:row-start-2">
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
            <MoreRow id="prices" name="Daily prices" line="A week to a year, and the last month as a table" symbol={signal.symbol} open={open} view={view}>
              {/* The ranges and the reader's own level, one tap in from the stock's page (ticker-v3.html keeps one small line there). */}
              <div className="pb-[12px]">
                <TickerPriceChart
                  symbol={signal.symbol}
                  series={history.series}
                  solo={solo}
                  accountLevel={data.mode === 'supabase' && watch && !watch.levelUnchecked ? watch.targetBuyZone ?? undefined : undefined}
                />
              </div>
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

        <div className="min-w-0 lg:col-start-2 lg:row-start-3">
          <SourceLine source={SOURCES} />
        </div>
      </div>
    </AppShell>
  );
}
