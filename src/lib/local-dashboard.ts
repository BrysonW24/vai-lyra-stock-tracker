import { RISK_READ } from '@/lib/portfolio-actions';
import type {
  ActionState,
  DashboardData,
  PortfolioHolding,
  SignalRow,
  SignalStatus,
  WatchlistRow,
} from '@/types/scanner';
import type { LocalHolding } from '@/lib/local-portfolio';
import { holdingSplitNote, inNewShares, type HoldingSplit } from '@/lib/holding-splits';
import { dayMove } from '@/lib/day-move';
import { readLevel, type SplitHistory } from '@/lib/level-splits';
import { withPortfolioWeights } from '@/lib/portfolio-totals';
import { tradeCurrency } from '@/lib/symbols';
import { APPROACHING_WITHIN_PCT, DEFAULT_TARGET_SIGNAL_SCORE } from '@/lib/watchlist-rule';
import type { LocalWatchItem } from '@/lib/local-watchlist';
import { isKnown } from '@/lib/score-words';

/** Live prices for names outside the scan, by symbol, and what a share split means for a holding. */
export type LocalQuotes = Record<string, { price?: number; changePercent?: number | null; asOf?: string | null; sessionDate?: string; source?: string; currency: string | null; split?: HoldingSplit; retired?: boolean; splitsRead?: 'ok' | 'failed'; /** The price lookup gave no answer (it failed, or was told to wait): not the same as a name with no listing. */ unread?: boolean }>;

/**
 * Keep the shared market scan while removing every private-looking sample field.
 * Solo client views then add only the holdings/watchlist that actually exist in
 * this browser. This prevents a seeded demo book from impersonating a new user.
 */
export function buildSoloMarketDashboard(
  source: DashboardData,
  signals: SignalRow[],
): DashboardData {
  // Solo has no scan run: the time it can vouch for is the newest price it actually read.
  const read = signals.filter((s) => !s.sample);
  const readAt = read.map((s) => s.lastUpdated).sort().at(-1) ?? '';
  return {
    ...source,
    // Solo is a distinct mode from demo: Supabase is absent but the user's own holdings/watchlist
    // live in this browser. Stamping it here stops surfaces re-deriving Solo from isSupabaseConfigured().
    mode: 'solo',
    signals,
    portfolio: [],
    watchlist: [],
    alerts: [],
    // The '...source' spread used to carry the AUTHORED demo signal-change rows into
    // Solo's Live Wire (2026-08-14 audit). Solo has no recorded change history - empty
    // is the truth, same ruling as the live path in data.ts.
    signalChanges: [],
    latestRun: {
      ...source.latestRun,
      startedAt: readAt,
      finishedAt: readAt,
      // Solo scores daily bars for these names only; say that, not the sample run's 1H of ~100.
      timeframe: '1d',
      tickersScanned: read.length,
      portfolioOverlaysCreated: 0,
      watchlistOverlaysCreated: 0,
      alertsSent: 0,
    },
  };
}

/**
 * Solo port of the worker's `risk_state_for` (portfolio_engine.py:6-21) - the SAME rules the
 * account-backed engine uses, so a Solo user's protect-capital exits fire identically. Deriving it
 * (rather than the old hardcoded 'neutral') is the 2026-07-27 audit V4 fix: a Solo holding the
 * scanner has marked invalidated/weakening now surfaces the exit/reduce-risk action that
 * computePortfolioActions keys off riskState, instead of being silently downgraded to neutral.
 */
function soloRiskState(
  signalStatus: SignalStatus,
  unrealisedPct: number,
  rsi: number,
): PortfolioHolding['riskState'] {
  if (signalStatus === 'invalidated') return 'invalidated';
  if (unrealisedPct > 20 && rsi > 70) return 'overextended';
  if (signalStatus === 'weakening') return 'elevated_risk';
  if (signalStatus === 'strong_setup') return 'opportunity';
  if (signalStatus === 'watchlist_setup') return 'watch';
  return 'neutral';
}

/**
 * Convert Solo's browser-local holdings into the same display model used by the
 * account-backed dashboard. Prices and signal fields come from the current scan;
 * the user's quantities and cost basis remain the source of truth. Cost basis includes
 * the user's brokerage fee so Solo P/L matches the worker's fee-inclusive cost base
 * (portfolio_engine.py:45) rather than reading slightly higher. A name outside the scan takes its
 * price from `quotes` and carries no signal. A record written before a split is counted in new
 * shares; one that cannot be read across a split shows no value or gain (holding-splits.ts).
 */
export function buildLocalPortfolioHoldings(
  local: LocalHolding[],
  signals: SignalRow[],
  quotes: LocalQuotes = {},
  /** True where the split history is read after first paint: no gain until it has been. */
  { awaitSplits = false }: { awaitSplits?: boolean } = {},
): PortfolioHolding[] {
  const signalBySymbol = new Map(signals.map((signal) => [signal.symbol, signal]));
  const rows = local.map((recorded) => {
    const split = quotes[recorded.symbol]?.split;
    const counted = inNewShares(recorded.quantity, recorded.averageBuyPrice, split);
    const holding = { ...recorded, quantity: counted.quantity, averageBuyPrice: counted.averagePrice };
    const signal = signalBySymbol.get(holding.symbol);
    // Outside the scanned universe there is NO market price. The old fallback echoed
    // the user's own buy price as 'Current', so cost rendered as market value and P/L
    // as a measured $0.00 (2026-08-14 audit). NaN renders '-' via the formatters and
    // is excluded from the totals below.
    // A close the read failed to refresh is an authored sample, not a price (signal.sample).
    const scanned = signal != null && signal.close > 0 && !signal.sample;
    const quote = quotes[holding.symbol];
    const currentPrice = scanned ? signal.close : (quote?.price ?? Number.NaN);
    const priced = Number.isFinite(currentPrice);
    const fee = typeof holding.brokerageFee === 'number' && holding.brokerageFee > 0 ? holding.brokerageFee : 0;
    const cost = holding.averageBuyPrice * holding.quantity + fee;
    // Old and new shares cannot be told apart: no figure, never a split read as a loss.
    const countable = priced && split?.state !== 'unknown';
    const marketValue = countable ? currentPrice * holding.quantity : Number.NaN;
    const splitCheck: PortfolioHolding['splitCheck'] = !awaitSplits || quote?.splitsRead === 'ok' ? undefined : (quote?.splitsRead ?? 'pending');
    // No cost saved: no gain at all, not 0% and not the whole value.
    const unrealisedPnl = countable && splitCheck !== 'pending' && holding.averageBuyPrice > 0 ? marketValue - cost : Number.NaN;
    const unrealisedPnlPercent = (unrealisedPnl / cost) * 100;
    return {
      holding,
      signal,
      currentPrice,
      marketValue,
      unrealisedPnl,
      unrealisedPnlPercent,
      currency: tradeCurrency(holding.symbol, quote?.currency),
      priceAsOf: scanned ? signal.lastUpdated : (quote?.asOf ?? null),
      ...(!scanned && quote?.sessionDate ? { priceSessionDate: quote.sessionDate, priceSource: quote.source } : {}),
      retired: quote?.retired === true,
      splitCheck,
      splitUnclear: split?.state === 'unknown',
      splitNote: holdingSplitNote(recorded.symbol, recorded.quantity, split) ?? undefined,
    };
  });

  return withPortfolioWeights(rows.map(
    ({
      holding,
      signal,
      currentPrice,
      marketValue,
      unrealisedPnl,
      unrealisedPnlPercent,
      currency,
      priceAsOf,
      priceSessionDate,
      priceSource,
      retired,
      splitCheck,
      splitUnclear,
      splitNote: note,
    }) => {
      const signalStatus = (signal?.status ?? 'no_signal') as SignalStatus;
      const rsi = signal?.rsi ?? 0;
      const riskState = soloRiskState(signalStatus, splitCheck ? Number.NaN : unrealisedPnlPercent, rsi);
      return {
        // Solo rows have no DB id; the portfolio page removes them by symbol from local storage.
        id: null,
        symbol: holding.symbol,
        quantity: holding.quantity,
        averagePrice: holding.averageBuyPrice,
        currentPrice,
        marketValue,
        unrealisedPnl,
        unrealisedPnlPercent,
        currency,
        priceAsOf,
        ...(signal?.priceDay && signal?.scoredOn === 'daily' ? { priceBarDay: signal.priceDay, priceFinal: signal.priceFinal } : {}),
        ...(priceSessionDate ? { priceSessionDate, priceSource } : {}),
        portfolioWeight: 0,
        signalScore: signal ? signal.score : null,
        scoreDelta: signal ? signal.scoreDelta : null,
        signalStatus,
        actionState: (signal?.actionState ?? 'hold') as ActionState,
        rsi,
        // Outside the scanned universe there is no engine read at all: the score is null and the
        // other zeros above are structural placeholders; PortfolioView renders "not scanned" instead.
        scanned: signal != null && !signal.sample,
        macdState: signal?.macdState ?? 'Not scanned',
        riskState,
        ...(retired ? { retired } : {}),
        ...(splitCheck ? { splitCheck } : {}),
        ...(splitUnclear ? { splitUnclear } : {}),
        ...(note ? { splitNote: note } : {}),
        suggestedAction: retired ? 'No longer covered' : signal ? RISK_READ[riskState] : 'Price only',
        brokerageFee: holding.brokerageFee ?? null,
        explanation: signal?.explanation ?? {
          action: 'hold',
          triggeredBecause: [],
          missingConfirmation: [],
          riskNotes: [],
        },
        purchaseDate: holding.purchaseDate,
        notes: holding.notes,
      };
    },
  ));
}

/**
 * Build trigger rows only for local watchlist items that have an explicit target.
 * A missing target is not silently replaced with a fabricated price; the UI renders
 * those names as tracked-only and invites the user to set one.
 */
export function buildLocalWatchlistRows(
  local: LocalWatchItem[],
  signals: SignalRow[],
  quotes: LocalQuotes = {},
  splitHistory: (symbol: string) => SplitHistory = () => undefined,
): WatchlistRow[] {
  const signalBySymbol = new Map(signals.map((signal) => [signal.symbol, signal]));

  return local.flatMap((item) => {
    if (
      typeof item.targetBuyPrice !== 'number' ||
      !Number.isFinite(item.targetBuyPrice) ||
      item.targetBuyPrice <= 0
    ) {
      return [];
    }

    const signal = signalBySymbol.get(item.symbol);
    const targetSignalScore = item.targetSignalScore ?? DEFAULT_TARGET_SIGNAL_SCORE;
    // Never substitute the user's TARGET as the live price - an unscanned symbol used
    // to render its target as 'Current' with distance 0.0% and a full 'price into
    // zone' bar (2026-08-14 audit).
    const scanned = signal != null && signal.close > 0 && !signal.sample;
    const currentPrice = scanned ? signal.close : (quotes[item.symbol]?.price ?? Number.NaN);
    const priced = Number.isFinite(currentPrice);
    const reading = readLevel(item.symbol, item.targetBuyPrice, item.levelSetAt, splitHistory(item.symbol));
    const level = reading.level;
    const distanceToTarget = priced && level !== null
      ? ((currentPrice - level) / level) * 100
      : Number.NaN;
    const invalidated =
      signal?.status === 'invalidated' || signal?.status === 'weakening';
    const priceGateMet = priced && level !== null && currentPrice <= level;
    // An unscored name never meets the score gate: no score is not a 0 that happens to fall short.
    const scoreGateMet = isKnown(signal?.score) && signal.score >= targetSignalScore;
    const triggerState: WatchlistRow['triggerState'] = invalidated
      ? 'invalidated'
      : priceGateMet && scoreGateMet
        ? 'triggered'
        : distanceToTarget > 0 && distanceToTarget <= APPROACHING_WITHIN_PCT
          ? 'approaching'
          : 'not_ready';

    return [
      {
        symbol: item.symbol,
        companyName: signal?.companyName ?? item.symbol,
        category: 'Local watchlist',
        targetBuyZone: level ?? item.targetBuyPrice,
        ...(reading.note ? { levelNote: reading.note } : {}),
        ...(level === null ? { levelUnchecked: true } : {}),
        currentPrice,
        dayChangePct: dayMove(item.symbol, scanned ? { signal } : { quote: quotes[item.symbol] })?.pct ?? null,
        distanceToTarget,
        signalScore: signal ? signal.score : null,
        scoreDelta: signal ? signal.scoreDelta : null,
        ...(signal?.priceFinal === false ? { scoreOpen: true, scoredThrough: signal.scoredThrough ?? null } : {}),
        signalStatus: (signal?.status ?? 'no_signal') as SignalStatus,
        triggerState,
        targetSignalScore,
        scanned,
        priceAsOf: scanned ? signal.lastUpdated : (quotes[item.symbol]?.asOf ?? null),
        ...(scanned && signal.priceDay && signal.scoredOn === 'daily' ? { priceBarDay: signal.priceDay, priceFinal: signal.priceFinal } : {}),
        ...(!scanned && quotes[item.symbol]?.sessionDate ? { priceSessionDate: quotes[item.symbol].sessionDate, priceSource: quotes[item.symbol].source } : {}),
        rsi: signal?.rsi ?? Number.NaN,
        macdHistogram: signal?.macdHistogram ?? Number.NaN,
        volumeRatio: signal?.volumeRatio ?? Number.NaN,
        alertStatus: level === null ? 'Not checked' : 'Device only',
        notes: item.notes ?? '',
        explanation: signal?.explanation ?? {
          action: 'hold',
          triggeredBecause: [],
          missingConfirmation: [],
          riskNotes: [],
        },
      },
    ];
  });
}
