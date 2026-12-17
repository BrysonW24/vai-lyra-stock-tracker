import { bookTotals, currencyOf, weightText, NO_COST, hasCost, gainTone, splitCaveat } from '@/lib/portfolio-totals';
import { AsOfMark } from '@/components/tickers/AsOfMark';
import Link from 'next/link';
import { Suspense } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { DailyBriefCard } from '@/components/DailyBriefCard';
import { MarketStoryCard } from '@/components/market-story/MarketStoryCard';
import { NextBestActions } from '@/components/NextBestActions';
import { AiOfferCard } from '@/components/AiOfferCard';
import { ExecutiveStrip } from '@/components/ExecutiveStrip';
import { PrimeSetupsBoard } from '@/components/PrimeSetupsBoard';
import { CatalystCountdown } from '@/components/CatalystCountdown';
import { getCalendarEventsLive } from '@/lib/calendar-live';
import { CatalystRadar } from '@/components/CatalystRadar';
import { SignalEventsPanel } from '@/components/SignalEventsPanel';
import { WatchlistTriggerBoard } from '@/components/WatchlistTriggerBoard';
import type { SignalRow } from '@/types/scanner';
import { HoldingsMomentumBoard } from '@/components/HoldingsMomentumBoard';
import { AlertsMutedNotice } from '@/components/simple/AlertsMutedNotice';
import { GettingStartedBanner, WhenNoTopRow } from '@/components/GettingStartedBanner';
import { ProductTour } from '@/components/ProductTour';
import { MarketContextStrip } from '@/components/MarketContextStrip';
import { MacroContextStrip } from '@/components/MacroContextStrip';
import { IntelligenceTicker } from '@/components/IntelligenceTicker';
import { Insight } from '@/components/Insight';
import { MetricStrip } from '@/components/MetricStrip';
import { SignalTable } from '@/components/SignalTable';
import { HomeResearchFigureSource } from '@/components/HomeResearchFigureSource';
import { StatusBadge } from '@/components/StatusBadge';
import { CommandLayout, type CommandSectionNode } from '@/components/CommandLayout';
import { HomeDate } from '@/components/HomeDate';
import { LocalContextBar } from '@/components/LocalContextBar';
import { GoalCockpit } from '@/components/GoalCockpit';
import { computeGoalProgress } from '@/lib/goal';
import { computePortfolioActions } from '@/lib/portfolio-actions';
import { directCallsAllowed } from '@/lib/ai/recommend/levels';
import { after } from 'next/server';
import { callsFrom, recordCalls } from '@/lib/calls/record';
import { createSupabaseServiceClient, getSessionUser } from '@/lib/supabase/server';
import { computeOrientation } from '@/lib/orientation';
import { getIntelligenceLive } from '@/lib/intelligence-live';
import { getUserConstraints } from '@/lib/ai/user-context';
import { getDashboardData } from '@/lib/data';
import { getMarketContextLive, getMacroContextLive, getFxRatesLive } from '@/lib/market-context-live';
import { getSetupStatus } from '@/lib/setup-status';
import { getPaperAccountSummaryAuthAware } from '@/lib/trading/paper-account-repo';
import { loadTwinAffinity } from '@/lib/twin/repo';
import { applyAffinityTiebreak, affinityFor } from '@/lib/twin/ranking';
import { CurrencyNotSet } from '@/components/CurrencyNotSet';
import { formatCurrency, formatNumber, formatPercent, toneClass, trendArrow } from '@/lib/format';
import { PaperBotStrip } from '@/components/paper-bot/PaperBotStrip';
import { SoloCommandLayout } from '@/components/SoloCommandLayout';
import { HomeFootLink, homeWidgets } from '@/components/simple/SimpleHome';
import { SimpleComingUp } from '@/components/simple/SimpleComingUp';
import { SimpleAlerts } from '@/components/simple/SimpleAlerts';
import { TelegramOffer } from '@/components/simple/TelegramOffer';
import { getHomeAccount } from '@/lib/home-account';
import { SimpleEconomyLoader, SimpleEconomyPending } from '@/components/simple/SimpleEconomy';
import { buildEmergenceShortlist } from '@/lib/small-cap-lifecycle';
import { getStoredFundMoves } from '@/lib/investor-filings';
import { getThemes } from '@/lib/world-radar';
import { byChangeDesc, byScoreDesc, changeText, isKnown, knownDesc, knownScores, NO_SCORE_YET, scoreText } from '@/lib/score-words';

export const metadata = { title: { absolute: 'Home · Lyra' } };

const NEEDS_DASHBOARD = new Set([
  'goal-cockpit', 'runners', 'metrics', 'daily-brief', 'next-best', 'prime', 'charts', 'signals',
  'watchlist', 'portfolio-exposure', 'compact-feed', 'strongest', 'gov-caps',
]);

/**
 * HOME - one screen for everyone, made of widgets (founder, 2026-12-13: "bring it all back...
 * give the user the power to customize with what they want"). The Simple and Full switch no
 * longer changes Home: the calm cards and the command centre's boards are all widgets here, a
 * few on by default, the rest one tap away in Customise. The order they are built in below is
 * the default order; which are on before the reader has chosen lives in `HOME_WIDGETS`.
 */
// The argument itself is required: Next's generated PageProps check refuses an optional one (only tsc in the build sees it).
export default async function OverviewPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  // "/?goal=1" (the goal-pace action and the /goal reply on Telegram) asks for the goal panel, which
  // is off by default: it is drawn first for this visit, and the reader's own layout is left alone.
  const asked = (await searchParams)?.goal === '1' ? { id: 'goal-cockpit', missing: 'Your goal could not load' } : undefined;
  const soloMode = !(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  // These reads are independent - fetch them concurrently instead of one-after-another
  // so the server render waits on the slowest, not the sum.
  const [data, marketContext, macroContext, setupStatus, paperAccount, twinAffinity, constraints, calendar, intel, user, fx, account] = await Promise.all([
    getDashboardData(),
    getMarketContextLive(),
    getMacroContextLive(),
    getSetupStatus(),
    getPaperAccountSummaryAuthAware(),
    loadTwinAffinity().catch(() => null),
    getUserConstraints().catch(() => null),
    // Live calendar feeds the countdown hero (RBA/FOMC/IPO/earnings). Degrades to the
    // sample set inside getCalendarEventsLive; a hard failure just means no live moments.
    getCalendarEventsLive().catch(() => null),
    // Live news feeds the orientation + holdings intel; source 'sample' means the bundled
    // demo feed, which may only render on the demo tour - never against a real book.
    getIntelligenceLive().catch(() => null),
    getSessionUser().catch(() => null),
    // The day's AUD/USD, so a book in two currencies has one total (row 297); null keeps them beside it.
    getFxRatesLive().catch(() => null),
    getHomeAccount(),
  ]);

  // Small caps whose backing profile names a GOVERNMENT body - the join the founder
  // asked for ("small caps that are taking advantage of that"). Derived from the same
  // deterministic lifecycle engine /small-caps uses, filtered, never re-scored here.
  const momentumBySymbol = knownScores(data.signals);
  const govBackedCaps = buildEmergenceShortlist(momentumBySymbol, 24, await getStoredFundMoves()).filter((c) => c.backing.government);
  // Themes ranked by their authored research scores, strongest first. These are analyst-set
  // in content/themes.jsonl (NOT engine-computed) - the copy says so, per the honesty audit.
  const allThemes = getThemes();
  const themes = [...allThemes].sort((a, b) => b.momentum + b.capitalFlow - (a.momentum + a.capitalFlow)).slice(0, 5);

  // Goal cockpit inputs: standing (equity = holdings + cash), return basis, and the risk/goal profile
  // that personalises the action thresholds. Deterministic; safe in demo (constraints null -> cash 0).
  // One total in the base currency (other currencies converted at the day's rate, said beside it); priced holdings only.
  // A reader who saved no currency has none: it is said on the page, never filled in as US dollars, and their cash is left out.
  const baseCurrency = constraints?.baseCurrency ?? null;
  const cashAvailable = typeof constraints?.cashAvailable === 'number' && baseCurrency !== null ? constraints.cashAvailable : 0;
  const book = bookTotals(data.portfolio, baseCurrency, cashAvailable, fx);
  const inBase = book.currency === baseCurrency;
  const equity = book.value + cashAvailable;
  const goal = computeGoalProgress({
    equity,
    investedBasis: book.cost,
    uncostedValue: book.uncostedValue,
    noReturn: book.noGain,
    returnDoubted: book.doubted,
    currency: book.currency,
    cashAvailable,
    monthlyContribution: inBase ? (constraints?.monthlyContribution ?? null) : null,
    targetAmount: inBase ? (constraints?.goalTargetAmount ?? null) : null,
    primaryGoal: constraints?.primaryGoal ?? null,
  });
  const direct = directCallsAllowed({ email: user?.email, solo: soloMode });
  const portfolioActions = computePortfolioActions({
    holdings: data.portfolio,
    cashAvailable,
    equity,
    riskComfort: constraints?.riskComfort ?? null,
    maxPositionPct: constraints?.maxPositionSizePct ?? null,
    // Only a reader who can set a target is sent to the goal panel about it.
    goalBehind: goal.pace === 'behind' && setupStatus.signedIn,
    direct,
  });
  // The owner's own direct calls are kept so how they turned out can be measured (rows 287, 288).
  // After the response, from a live book only; nothing on this page depends on it.
  if (direct && user && data.mode !== 'demo' && !data.unavailable) {
    const made = callsFrom(portfolioActions, data.portfolio);
    after(() => recordCalls(createSupabaseServiceClient(), user.id, made).then(() => {}));
  }
  // Two-sided orientation: the news flow (good and bad) across the names you hold AND watch.
  // Honesty rule (2026-08-11 audit): LIVE news orients; the bundled sample feed may only
  // orient the demo tour's sample book - fabricated headlines never touch a real holding.
  const intelIsLive = intel?.source === 'live';
  const orientationNews = intelIsLive || data.mode === 'demo' ? (intel?.feed ?? []) : [];
  const orientation = computeOrientation({
    news: orientationNews,
    heldSymbols: data.portfolio.map((h) => h.symbol),
    watchedSymbols: data.watchlist.map((w) => w.symbol),
  });
  const orientationSample = !intelIsLive && orientationNews.length > 0;
  const cockpitEmpty = data.portfolio.length === 0 && cashAvailable <= 0;
  // Strongest setups: real strong_setup rows when they exist; otherwise fall back to
  // the top-scored names so the table is never blank (labelled honestly below).
  const trueStrong = data.signals.filter((signal) => signal.status === 'strong_setup');
  const hasStrong = trueStrong.length > 0;
  const strongBase = hasStrong ? trueStrong.slice(0, 5) : [...data.signals].sort(byScoreDesc).slice(0, 5);
  // Twin-affinity tiebreak: reorders ONLY equal-score names toward the user's interests. The score
  // still gates - a lower-scored name can never jump a higher one - and nothing is hidden (anti-bubble).
  const strongSignals = twinAffinity
    ? applyAffinityTiebreak(strongBase, (s) => s.score ?? Number.NEGATIVE_INFINITY, (s) => affinityFor(s.symbol, twinAffinity))
    : strongBase;
  const watchlistNearTrigger = [...data.watchlist].sort(byChangeDesc).slice(0, 5);
  const portfolioRows = data.portfolio.slice(0, 4);
  const sigBySymbol = new Map(data.signals.map((s) => [s.symbol, s]));
  const bookSignals =
    data.portfolio.length > 0
      ? data.portfolio.map((h) => sigBySymbol.get(h.symbol)).filter((s): s is SignalRow => Boolean(s))
      : [...data.signals].sort(byScoreDesc).slice(0, 4);
  const watchlistSignals = data.watchlist
    .map((w) => ({ row: w, signal: sigBySymbol.get(w.symbol) }))
    .filter((x): x is { row: (typeof data.watchlist)[number]; signal: SignalRow } => Boolean(x.signal));
  const stripPanels = [
    { label: data.portfolio.length > 0 ? 'Your book' : 'Top signals', signals: bookSignals },
    {
      label: 'Watchlist leaders',
      signals: [...watchlistSignals].sort((a, b) => knownDesc(a.row.scoreDelta, b.row.scoreDelta)).map((x) => x.signal).slice(0, 4),
    },
    {
      label: 'Watchlist losers',
      signals: [...watchlistSignals].sort((a, b) => a.signal.priceChange1d - b.signal.priceChange1d).map((x) => x.signal).slice(0, 4),
    },
    {
      label: 'Watchlist picks',
      signals: [...watchlistSignals]
        .filter((x) => x.row.triggerState === 'approaching' || x.row.triggerState === 'triggered' || x.signal.status === 'strong_setup')
        .sort((a, b) => knownDesc(a.row.signalScore, b.row.signalScore))
        .map((x) => x.signal)
        .slice(0, 4),
    },
  ];

  const calm = new Map(
    homeWidgets({
      data,
      govBackedCaps,
      themes,
      themeCount: allThemes.length,
      setupStatus,
      economySlot: (
        <Suspense fallback={<SimpleEconomyPending />}>
          <SimpleEconomyLoader />
        </Suspense>
      ),
      comingUpSlot: <SimpleComingUp data={data} events={calendar?.events ?? []} source={calendar?.source ?? 'sample'} />,
    }).map((widget) => [widget.id, widget]),
  );
  const calmWidget = (id: string): CommandSectionNode => calm.get(id) ?? { id, node: null };

  // The order here is the DEFAULT order; the reader reorders, adds and removes in Customise.
  // First the widgets that are on before the reader has chosen, then the ones that wait there.
  const sections: CommandSectionNode[] = [
    { id: 'markets-tape', node: <MarketContextStrip data={marketContext} /> },
    calmWidget('book'),
    calmWidget('watching'),
    // A public scan may be available even when the reader has no account.
    { id: 'telegram', node: user && !soloMode ? <TelegramOffer connected={account.telegramConnected} summary={account.telegramSummary} /> : null },
    calmWidget('setups'),
    calmWidget('movers'),
    // orientationNews is already the rule's gate (live feed, or sample on the demo tour only) -
    // passing the raw sample feed here serialized fabricated Goldman headlines into the live
    // page payload even though the tape never drew them.
    { id: 'news-tape', node: <IntelligenceTicker feed={orientationNews} source={intel?.source ?? 'sample'} pageMode={data.mode} /> },
    calmWidget('coming-up'),
    { id: 'alerts', node: user && !soloMode ? <SimpleAlerts alerts={account.alerts} data={data} /> : null },
    { id: 'au-tape', node: <MacroContextStrip data={macroContext} /> },
    { id: 'goal-cockpit', node: <>{constraints && baseCurrency === null && <CurrencyNotSet holdings={data.portfolio} />}<GoalCockpit goal={goal} actions={portfolioActions} orientation={orientation} orientationSample={orientationSample} baseCurrency={book.currency} totalsNote={[book.note, book.gainNote].filter(Boolean).join('. ') || null} currentTarget={constraints?.goalTargetAmount ?? null} canSetTarget={setupStatus.signedIn} noTarget={setupStatus.signedIn ? undefined : 'signed-out'} isEmptyState={cockpitEmpty} noHoldings={data.portfolio.length === 0} /></> },
    { id: 'runners', node: <ExecutiveStrip panels={stripPanels} /> },
    { id: 'metrics', node: <MetricStrip data={data} /> },
    { id: 'paper-bot', node: <PaperBotStrip account={paperAccount} /> },
    { id: 'ai-offer', node: <AiOfferCard /> },
    { id: 'insight', node: <Insight /> },
    { id: 'date-weather', node: <section className="terminal-panel rounded-panel px-4 py-1"><LocalContextBar /></section> },
    { id: 'daily-brief', node: <DailyBriefCard data={data} market={marketContext} /> },
    { id: 'market-story', node: <MarketStoryCard /> },
    calmWidget('economy'),
    { id: 'next-best', node: <NextBestActions signals={data.signals} portfolio={data.portfolio} watchlist={data.watchlist} /> },
    { id: 'prime', node: <PrimeSetupsBoard signals={data.signals} /> },
    { id: 'countdown', node: <CatalystCountdown events={calendar?.events ?? []} calendarSource={calendar?.source ?? 'sample'} pageMode={data.mode} /> },
    { id: 'charts', node: <HoldingsMomentumBoard holdings={data.portfolio} signals={data.signals} tickers={data.tickers} intel={intel && (intelIsLive || data.mode === 'demo') ? { feed: intel.feed, hypeMap: intel.hypeMap, source: intel.source } : null} pageMode={data.mode} /> },
    { id: 'signals', node: <SignalEventsPanel signals={data.signals} /> },
    { id: 'catalysts', node: <CatalystRadar /> },
    { id: 'watchlist', node: <WatchlistTriggerBoard rows={watchlistNearTrigger} /> },
    {
      id: 'portfolio-exposure',
      node: (
        <section className="terminal-panel overflow-hidden rounded-panel">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-3">Portfolio exposure / current holdings</p>
              <p className="mt-0.5 font-mono text-[10px] text-ink-2">What you hold, its weight and its risk state</p>
            </div>
            <Link href="/portfolio" className="inline-flex items-center gap-1 rounded border border-line-strong bg-panel px-2 py-1 text-xs text-ink-2 transition hover:text-ink">
              Portfolio <ArrowUpRight size={12} />
            </Link>
          </div>
          {portfolioRows.length === 0 ? (
            // A signed-in user with no holdings used to see a header over an empty bordered grid
            // (2026-07-27 audit V3 fix) - give the live path the same honest empty state the Solo path has.
            <p className="px-3 py-6 text-center font-mono text-xs text-ink-3">
              No holdings yet.{' '}
              <Link href="/portfolio" className="text-pending transition hover:text-ink">Add one</Link>{' '}
              to see your exposure, weights and per-position risk here.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-px bg-line md:grid-cols-2 xl:grid-cols-4">
              {portfolioRows.map((holding) => (
                <div className="bg-panel-deep p-2" key={holding.symbol}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-sm font-semibold text-ink">{holding.symbol}</p>
                      <p className="font-mono text-[10px] text-ink-3">Weight {weightText(holding)}</p>
                    </div>
                    <span className="rounded border border-line-strong bg-panel px-1.5 py-0.5 font-mono text-[10px] text-accent">
                      {holding.suggestedAction}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                    <span className="text-ink-3">Value</span>
                    <span className="text-right text-ink-title">{formatCurrency(holding.marketValue, currencyOf(holding))}</span>
                    <span className="text-ink-3">P/L</span>
                    <span className={`text-right ${gainTone(holding)}`}>{hasCost(holding) ? `${formatCurrency(holding.unrealisedPnl, currencyOf(holding))}${splitCaveat(holding)}` : NO_COST}</span>
                    <span className="text-ink-3">Signal</span>
                    <span className="text-right text-ink-title">{isKnown(holding.signalScore) ? `${scoreText(holding.signalScore)} ${changeText(holding.scoreDelta, holding.signalScore)}` : NO_SCORE_YET}</span>
                    <span className="text-ink-3">Risk</span>
                    <span className="text-right text-ink-title">{holding.riskState.replaceAll('_', ' ')}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ),
    },
    {
      id: 'compact-feed',
      node: (
        <Suspense fallback={<div className="terminal-panel rounded-panel p-4 text-sm text-ink-3">Loading compact ticker feed...</div>}>
          <SignalTable
            signals={data.signals.slice(0, 5)}
            compact
            portfolioSymbols={data.portfolio.map((holding) => holding.symbol)}
            watchlistSymbols={data.watchlist.map((item) => item.symbol)}
            title="Compact ticker feed"
            pilotLine={false}
          />
        </Suspense>
      ),
    },
    {
      id: 'strongest',
      node: (
        <section className="terminal-panel overflow-hidden rounded-panel">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-3">{hasStrong ? 'Strongest setups' : 'Highest scores'}</p>
              <p className="mt-0.5 font-mono text-[10px] text-ink-2">
                {hasStrong ? 'Ranked backend signal outputs' : 'No strong setups right now. These are the highest-scored radar names, not strong setups'}
              </p>
            </div>
            <Link href="/radar" className="inline-flex items-center gap-1 rounded border border-line-strong bg-panel px-2 py-1 text-xs text-ink-2 transition hover:text-ink">
              Radar <ArrowUpRight size={12} />
            </Link>
          </div>
          {/* Mobile cards - this was the one table in the app with no card fallback,
              forcing sideways scrolling at 375px. Mirrors the SignalTable card shape. */}
          <div className="divide-y divide-line md:hidden">
            {strongSignals.map((signal) => (
              <div className="flex items-center gap-1 px-3 py-2.5" key={signal.symbol}>
              <Link href={`/tickers/${signal.symbol}`} className="block min-w-0 flex-1" prefetch={false}>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-sm font-semibold text-ink">{signal.symbol}</span>
                      <StatusBadge status={signal.status} signal={signal} />
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-ink-2">
                      RSI {formatNumber(signal.rsi)}{trendArrow(signal.rsiDelta)} | Hist {formatNumber(signal.macdHistogram, 2)}{trendArrow(signal.histDelta)} | Vol {formatNumber(signal.volumeRatio, 2)}x | Low {formatPercent(signal.distanceFromLow)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right font-mono">
                    <p className="text-base font-semibold leading-none text-ink">{scoreText(signal.score)}</p>
                    <p className={`text-[11px] ${toneClass(signal.scoreDelta)}`}>{changeText(signal.scoreDelta, signal.score)}</p>
                    <AsOfMark open={signal.priceFinal === false} scoredThrough={signal.scoredThrough} className="block" />
                  </div>
                </div>
              </Link>
              <HomeResearchFigureSource signal={signal} solo={soloMode} large />
              </div>
            ))}
          </div>
          <div className="no-scrollbar hidden overflow-x-auto md:block">
            <table className="min-w-[640px] text-left text-xs md:min-w-full">
              <thead className="bg-chrome font-mono uppercase text-ink-3">
                <tr>
                  <th className="px-3 py-2">Ticker</th>
                  <th className="px-3 py-2">Score</th>
                  <th className="px-3 py-2">Delta</th>
                  <th className="px-3 py-2">RSI</th>
                  <th className="px-3 py-2">Hist</th>
                  <th className="px-3 py-2">Vol</th>
                  <th className="px-3 py-2">Low</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {strongSignals.map((signal) => (
                  <tr className="font-mono text-ink-title hover:bg-line/30" key={signal.symbol}>
                    <td className="px-3 py-2 font-semibold text-ink">
                      <Link href={`/tickers/${signal.symbol}`} className="inline-flex items-center gap-1">
                        {signal.symbol} <ArrowUpRight size={11} />
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-base font-semibold">
                      {scoreText(signal.score)}
                      <AsOfMark open={signal.priceFinal === false} scoredThrough={signal.scoredThrough} className="block font-sans" />
                    </td>
                    <td className={`px-3 py-2 ${toneClass(signal.scoreDelta)}`}><span className="inline-flex items-center gap-1">{changeText(signal.scoreDelta, signal.score)} <HomeResearchFigureSource signal={signal} solo={soloMode} /></span></td>
                    <td className="px-3 py-2">{formatNumber(signal.rsi)}{trendArrow(signal.rsiDelta)}</td>
                    <td className="px-3 py-2">{formatNumber(signal.macdHistogram, 2)}{trendArrow(signal.histDelta)}</td>
                    <td className="px-3 py-2">{formatNumber(signal.volumeRatio, 2)}x</td>
                    <td className="px-3 py-2">{formatPercent(signal.distanceFromLow)}</td>
                    <td className="px-3 py-2"><StatusBadge status={signal.status} signal={signal} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ),
    },
  ];

  const setupWidget = calmWidget('setup');
  sections.push(calmWidget('awards'), calmWidget('gov-caps'), calmWidget('themes'), {
    ...setupWidget,
    // The row is usually at the top of Home already: the widget then draws nothing.
    node: <WhenNoTopRow signedIn={setupStatus.signedIn}>{setupWidget.node}</WhenNoTopRow>,
  });

  // The default cards explain failed reads inline. Keep optional boards that would mistake a
  // failed read for an empty account out of the page until it recovers, preserving saved positions.
  const availableSections = data.unavailable
    ? sections.map((section) => NEEDS_DASHBOARD.has(section.id) ? { ...section, node: null } : section)
    : sections;

  const header = {
    leading: <HomeDate />,
    afterHeader: (
      <>
        <AlertsMutedNotice alerts={setupStatus.alerts} />
        <GettingStartedBanner status={setupStatus} waitForTour />
      </>
    ),
  };

  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-[1072px] space-y-3 pb-28 min-[1100px]:space-y-4 xl:pb-6">
        <ProductTour />

        {soloMode ? (
          <SoloCommandLayout
            sourceData={data}
            market={marketContext}
            sections={availableSections}
            asked={asked}
            {...header}
          />
        ) : (
          <CommandLayout sections={availableSections} asked={asked} {...header} />
        )}

        <HomeFootLink data={data} />
      </div>
    </AppShell>
  );
}
