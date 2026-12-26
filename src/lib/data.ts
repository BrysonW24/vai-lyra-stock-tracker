import { RATES_CREDIT } from '@/lib/market/aud-per-usd';
import { WATCHLIST_ALERTS_SENT } from '@/lib/notifications/watchlist-sending';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { demoDashboardData } from '@/lib/demo-data';
import { isStoredRead } from '@/lib/bar-basis';
import { byScoreDesc, isKnown } from '@/lib/score-words';
import type { FxRates } from '@/lib/portfolio-totals';
import { applyLiveSignals, type DashboardPriceHistory } from '@/lib/live-signals';
import { isTrendState } from '@/lib/engine-read';
import { APPROACHING_WITHIN_PCT, DEFAULT_TARGET_SIGNAL_SCORE, watchMoveSteps } from '@/lib/watchlist-rule';
import { buildSoloMarketDashboard } from '@/lib/local-dashboard';
import { fetchAllRows, POSTGREST_PAGE_SIZE } from '@/lib/supabase/paging';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { directCallsAllowed } from '@/lib/ai/recommend/levels';
import { RISK_READ } from '@/lib/portfolio-actions';
import { lookupMarketQuote, type MarketQuote } from '@/lib/market/quote';
import { tradeCurrency } from '@/lib/symbols';
import { splitHistories, withSplits } from '@/lib/holding-splits-server';
import { dayMove } from '@/lib/day-move';
import { listingDay } from '@/lib/price-as-of';
import { laterDate, readLevel, type SplitHistory } from '@/lib/level-splits';
import { pickLatestRun } from '@/lib/latest-run';
import { readUnscored } from '@/lib/no-score';
import { readScanCoverage } from '@/lib/scan-coverage';
import { SAMPLE_LOTS, SAMPLE_WATCH } from '@/lib/sample-book';
import { withPortfolioWeights } from '@/lib/portfolio-totals';
import dashboardColumns from '@/lib/dashboard-columns.json';
import { momentumWords } from '@/lib/ticker-screen';
import { signalChangeLabel } from '@/lib/updates/signal-change-words';
import type {
  ActionState,
  AlertRow,
  DashboardData,
  LifecycleState,
  ScannerRun,
  SignalChange,
  SignalExplanation,
  SignalRow,
  SignalStatus,
  PortfolioHolding,
  TickerSetting,
  WatchlistRow,
} from '@/types/scanner';
import { nobodySignedIn } from '@/lib/auth/sign-in-check';
import { getUserConstraints } from '@/lib/ai/user-context';

export type SignalRecord = {
  symbol: string;
  timeframe: string;
  candle_time: string;
  signal_score: number;
  signal_type: string;
  signal_status: SignalStatus;
  previous_signal_score: number | null;
  signal_score_delta: number | null;
  action_state: ActionState | null;
  lifecycle_state: LifecycleState | null;
  explanation: Record<string, unknown> | null;
  // These five have never existed as columns (see the note on SIGNAL_COLUMNS). Optional, so the
  // mapper's fallback copy is what renders - exactly as it always has.
  rsi_summary?: string | null;
  macd_summary?: string | null;
  volume_summary?: string | null;
  trend_summary?: string | null;
  price_summary?: string | null;
  raw_payload: Record<string, unknown> | null;
};

type TickerRecord = {
  symbol: string;
  company_name: string | null;
  sector: string | null;
  industry: string | null;
  category: string | null;
  exchange: string | null;
  is_active: boolean | null;
  scan_enabled?: boolean | null;
  scan_timeframe?: string | null;
  /** The ticker's newest signal, embedded by the dashboard read (0 or 1 rows). */
  stock_signals?: SignalRecord[] | null;
};

/** The timeframe the hourly scanner writes; a ticker with no `scan_timeframe` is scanned on it. */
const DEFAULT_SCAN_TIMEFRAME = '1h';

/**
 * The columns each hot-path read names, kept in one JSON file so a gate can check them against the
 * real schema (`npm run check:app-columns`, run in CI against a database built from the migrations).
 *
 * Why a gate: v0.132.0 replaced `select('*')` with named columns taken from the TypeScript record
 * types - and five of the fields on `SignalRecord` (the `*_summary` ones) had never existed as
 * columns. `select('*')` had quietly returned them as undefined; naming them made every signal read
 * a 400, and the app fell back to the demo dataset for every user until it was caught. A type is a
 * claim about a row. Only the schema knows what columns exist.
 */
const TICKER_COLUMNS = dashboardColumns.stock_tickers.join(', ');
const SIGNAL_COLUMNS = dashboardColumns.stock_signals.join(', ');
const RUN_COLUMNS = dashboardColumns.stock_scanner_runs.join(', ');
const ALERT_COLUMNS = dashboardColumns.stock_alerts.join(', ');

/** The job whose runs are "the scan". The digest and outcome jobs log to the same table. */
export const SCANNER_JOB_NAME = 'hourly_stock_scanner';

type PortfolioPositionRecord = {
  id: string;
  symbol: string;
  quantity: number;
  average_buy_price: number;
  brokerage_fee: number | null;
  purchase_date: string | null;
  notes: string | null;
  is_active: boolean | null;
  /** When the lot was last edited (quantity, price). */
  updated_at?: string | null;
};

type PortfolioOverlayRecord = {
  position_id: string | null;
  symbol: string;
  candle_time: string;
  current_price: number | null;
  market_value: number | null;
  unrealised_pl: number | null;
  unrealised_pl_pct: number | null;
  portfolio_weight_pct: number | null;
  signal_score: number | null;
  signal_status: SignalStatus | null;
  action_state: ActionState | null;
  risk_state: PortfolioHolding['riskState'] | null;
  explanation: Record<string, unknown> | null;
};

type WatchlistItemRecord = {
  movement_alert_pcts?: number[] | null;
  move_steps_already_past?: number[] | null;
  /** The price when the name was added. Null for a name added without one. */
  reference_price?: number | null;
  id: string;
  symbol: string;
  target_price: number | null;
  target_signal_score: number | null;
  notes: string | null;
  is_active: boolean | null;
  /** Migration 086; absent until it is applied. */
  target_price_set_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type WatchlistOverlayRecord = {
  watchlist_item_id: string | null;
  symbol: string;
  candle_time: string;
  /** When the scan wrote the row. */
  created_at?: string | null;
  current_price: number | null;
  distance_to_target_price_pct: number | null;
  signal_score: number | null;
  signal_status: SignalStatus | null;
  watchlist_trigger_state: WatchlistRow['triggerState'] | null;
  explanation: Record<string, unknown> | null;
};

type RunRecord = {
  job_name: string;
  timeframe: string;
  started_at: string;
  finished_at: string | null;
  status: ScannerRun['status'];
  tickers_scanned: number | null;
  candles_saved: number | null;
  indicators_saved: number | null;
  signals_created: number | null;
  portfolio_overlays_created: number | null;
  watchlist_overlays_created: number | null;
  alerts_sent: number | null;
  payload?: Record<string, unknown> | null;
};

type AlertRecord = {
  symbol: string;
  channel: string;
  alert_type: string;
  message: string;
  payload: Record<string, unknown> | null;
  sent_status: string;
  sent_at: string | null;
  created_at: string;
};

function numberFromPayload(payload: Record<string, unknown> | null, key: string, fallback = 0): number {
  const value = payload?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function nullableNumberFromPayload(payload: Record<string, unknown> | null, key: string): number | null {
  const value = payload?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function textOrFallback(value: string | null, fallback: string): string {
  return value && value.trim().length > 0 ? value : fallback;
}

function arrayFromPayload(payload: Record<string, unknown> | null, key: string): string[] {
  const value = payload?.[key];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function explanationFromPayload(payload: Record<string, unknown> | null, action: ActionState): SignalExplanation {
  // The engine's plain read, where the worker wrote one (plain_read.py); older rows have none.
  const plainRead = arrayFromPayload(payload, 'plain_read');
  return {
    action,
    triggeredBecause: arrayFromPayload(payload, 'triggered_because'),
    missingConfirmation: arrayFromPayload(payload, 'missing_confirmation'),
    riskNotes: arrayFromPayload(payload, 'risk_notes'),
    ...(plainRead.length ? { plainRead } : {}),
  };
}

/**
 * What the ticker list says about a name's listing: the exchange as stored and whether it is active.
 * The one place a signal row gets them, for every builder that holds the list, so the chart can place the name.
 * A name not in the list gets neither (the chart then says it has no chart for it, never a guessed venue).
 */
export function listingOf(symbol: string, tickers: readonly TickerSetting[]): Pick<SignalRow, 'exchange' | 'tickerActive'> {
  const ticker = tickers.find((t) => t.symbol.toUpperCase() === symbol.toUpperCase());
  return ticker ? { exchange: ticker.exchange, tickerActive: ticker.isActive } : {};
}

/** The rows with their listing filled in from the list. */
export function withListings(rows: SignalRow[], tickers: readonly TickerSetting[]): SignalRow[] {
  return rows.map((row) => ({ ...row, ...listingOf(row.symbol, tickers) }));
}

export function latestSignals(records: SignalRecord[], tickers: TickerSetting[]): SignalRow[] {
  const companies = new Map(tickers.map((ticker) => [ticker.symbol, ticker.companyName]));
  const seen = new Set<string>();
  const rows: SignalRow[] = [];

  for (const record of records) {
    if (seen.has(record.symbol)) {
      continue;
    }

    seen.add(record.symbol);

    // Unknown stays unknown: a missing score is null (never a 0), a missing previous score leaves the
    // change null (a first scan, never "no change"), and a missing part is null (never a 0 bar).
    const rawScore: unknown = record.signal_score;
    const scored = typeof rawScore === 'number' && Number.isFinite(rawScore);
    const delta = record.signal_score_delta ?? nullableNumberFromPayload(record.raw_payload, 'score_delta');
    const previous = record.previous_signal_score;
    const knownDelta = delta ?? (scored && typeof previous === 'number' ? (rawScore as number) - previous : null);
    const parts = {
      rsiScore: nullableNumberFromPayload(record.raw_payload, 'rsi_score'),
      macdScore: nullableNumberFromPayload(record.raw_payload, 'macd_score'),
      priceLocationScore: nullableNumberFromPayload(record.raw_payload, 'price_location_score'),
      trendScore: nullableNumberFromPayload(record.raw_payload, 'trend_score'),
      volumeScore: nullableNumberFromPayload(record.raw_payload, 'volume_score'),
    };
    const storedTrend: unknown = record.raw_payload?.trend_state;

    rows.push({
      symbol: record.symbol,
      companyName: companies.get(record.symbol) ?? record.symbol,
      ...listingOf(record.symbol, tickers),
      score: scored ? Math.round(rawScore as number) : null,
      scoreDelta: scored ? knownDelta : null,
      status: record.signal_status,
      actionState: record.action_state ?? 'hold',
      lifecycleState: record.lifecycle_state ?? 'unchanged',
      signalType: record.signal_type,
      scoreBreakdown: parts,
      close: numberFromPayload(record.raw_payload, 'close'),
      // Unmeasured stays NaN (renders '-'); a 0 here read as a flat hour that was never measured.
      priceChange1h: nullableNumberFromPayload(record.raw_payload, 'price_change_1h') ?? Number.NaN,
      // The scanner stores no day change: it is read from daily prices after this (applyLiveSignals). A row those
      // prices do not answer for keeps NaN, so its move is not known on every screen.
      priceChange1d: nullableNumberFromPayload(record.raw_payload, 'price_change_1d') ?? Number.NaN,
      rsi: numberFromPayload(record.raw_payload, 'rsi_14'),
      previousRsi: numberFromPayload(record.raw_payload, 'previous_rsi_14'),
      rsiDelta: numberFromPayload(record.raw_payload, 'rsi_delta'),
      macdHistogram: numberFromPayload(record.raw_payload, 'macd_histogram'),
      previousMacdHistogram: numberFromPayload(record.raw_payload, 'previous_macd_histogram'),
      histDelta: numberFromPayload(record.raw_payload, 'hist_delta', numberFromPayload(record.raw_payload, 'macd_histogram_slope')),
      macdState: textOrFallback(record.raw_payload?.macd_state as string | null, 'Tracked'),
      histogramSlope: numberFromPayload(record.raw_payload, 'macd_histogram_slope'),
      volumeRatio: numberFromPayload(record.raw_payload, 'volume_ratio'),
      // A name with under 60 bars has no 60-bar low. NaN (renders '-'): a 0 here read as "at its low".
      distanceFromLow: nullableNumberFromPayload(record.raw_payload, 'distance_from_60_period_low') ?? Number.NaN,
      priceVsSma20: numberFromPayload(record.raw_payload, 'price_vs_sma_20'),
      priceVsSma50: numberFromPayload(record.raw_payload, 'price_vs_sma_50'),
      // A name too new for a 200-day average has none. NaN (renders '-'), as Solo's rows carry it: a 0 here read as "above".
      priceVsSma200: nullableNumberFromPayload(record.raw_payload, 'price_vs_sma_200') ?? Number.NaN,
      // The worker's trend state for the scored bar, where it was stored; null for older rows, never worked out here.
      trendState: isTrendState(storedTrend) ? storedTrend : null,
      lastAlert: null,
      lastUpdated: record.candle_time,
      explanation: explanationFromPayload(record.explanation, record.action_state ?? 'hold'),
      summary: {
        rsi: textOrFallback(record.rsi_summary ?? null, 'RSI evidence has not been summarized yet.'),
        macd: textOrFallback(record.macd_summary ?? null, 'MACD evidence has not been summarized yet.'),
        volume: textOrFallback(record.volume_summary ?? null, 'Volume evidence has not been summarized yet.'),
        trend: textOrFallback(record.trend_summary ?? null, 'Trend evidence has not been summarized yet.'),
        price: textOrFallback(record.price_summary ?? null, 'Price location evidence has not been summarized yet.'),
      },
    });
  }

  return rows.sort(byScoreDesc);
}

function mapTickers(records: TickerRecord[]): TickerSetting[] {
  return records.map((record) => ({
    symbol: record.symbol,
    companyName: record.company_name ?? record.symbol,
    sector: record.sector ?? 'Unknown',
    industry: record.industry ?? 'Unknown',
    category: record.category ?? 'unknown',
    exchange: record.exchange ?? 'Unknown',
    isActive: record.is_active ?? true,
    scanEnabled: record.scan_enabled ?? true,
  }));
}

/** Live mode with no run to report (none yet, or the read failed). */
const NO_RUN: ScannerRun = {
  jobName: SCANNER_JOB_NAME,
  timeframe: DEFAULT_SCAN_TIMEFRAME,
  status: 'skipped',
  startedAt: '',
  finishedAt: '',
  tickersScanned: 0,
  candlesSaved: 0,
  indicatorsSaved: 0,
  signalsCreated: 0,
  portfolioOverlaysCreated: 0,
  watchlistOverlaysCreated: 0,
  alertsSent: 0,
};

function mapRun(record: RunRecord | null): ScannerRun {
  if (!record) {
    return NO_RUN;
  }

  return {
    jobName: record.job_name,
    timeframe: record.timeframe,
    status: record.status,
    startedAt: record.started_at,
    finishedAt: record.finished_at ?? record.started_at,
    tickersScanned: record.tickers_scanned ?? 0,
    candlesSaved: record.candles_saved ?? 0,
    indicatorsSaved: record.indicators_saved ?? 0,
    signalsCreated: record.signals_created ?? 0,
    portfolioOverlaysCreated: record.portfolio_overlays_created ?? 0,
    watchlistOverlaysCreated: record.watchlist_overlays_created ?? 0,
    alertsSent: record.alerts_sent ?? 0,
    coverage: readScanCoverage(record.status, record.payload),
    unscored: readUnscored(record.status, record.payload),
  };
}

function mapAlerts(records: AlertRecord[]): AlertRow[] {
  return records.map((record) => ({
    symbol: record.symbol,
    channel: record.channel,
    alertType: record.alert_type,
    message: record.message,
    score: nullableNumberFromPayload(record.payload, 'score'),
    previousScore: nullableNumberFromPayload(record.payload, 'previous_score'),
    payload: record.payload,
    sentStatus: record.sent_status,
    sentAt: record.sent_at,
    createdAt: record.created_at,
  }));
}

/** Direct wording, for `directCallsAllowed` only. Everyone else sees RISK_READ. */
const ACTION_SUGGESTION: Record<string, string> = {
  buy_review: 'Add review',
  do_not_add: 'Hold / avoid adding',
  hold: 'Hold',
  trim: 'Consider trimming',
  exit_review: 'Exit review',
  watch: 'Watch',
};

const TRIGGER_ALERT_STATUS: Record<string, string> = {
  triggered: 'Triggered',
  approaching: 'Near trigger',
  building: 'Building',
  not_ready: 'Dormant',
};

/** Keep only the newest record per symbol (records arrive newest-first). */
function latestPerSymbol<T extends { symbol: string }>(records: T[]): Map<string, T> {
  const map = new Map<string, T>();
  for (const record of records) {
    if (!map.has(record.symbol)) map.set(record.symbol, record);
  }
  return map;
}

/** A stored score rounded, or null when there is none. */
function roundOrNull(score: number | null | undefined): number | null {
  return isKnown(score) ? Math.round(score) : null;
}

/** Scored within the same window a shared signal stays current. */
function isRecent(overlay: { candle_time: string } | null): boolean {
  return overlay != null && Date.now() - Date.parse(overlay.candle_time) <= STALE_SIGNAL_DAYS * 86_400_000;
}

/**
 * When the scan that last wrote this overlay ran. One row is kept per name per candle and every scan of
 * that candle rewrites it, so created_at is the first scan's time and a later scan read as an earlier
 * one. The worker keeps each scan's own time in the row (supabase_repo.watchlist_overlay_record); a row
 * from before that has none, and the page then gives no time, never the wrong one.
 */
function scannedAt(overlay: { explanation: Record<string, unknown> | null } | null): string | null {
  const at = overlay?.explanation?.scanned_at;
  return typeof at === 'string' && Number.isFinite(Date.parse(at)) ? at : null;
}

/** The indicator readings the worker keeps in the overlay of a name added by hand. */
function readingsFrom(overlay: { explanation: Record<string, unknown> | null } | null) {
  const raw = overlay?.explanation?.readings as Record<string, unknown> | undefined;
  if (!raw) return null;
  const num = (value: unknown) => (typeof value === 'number' ? value : undefined);
  return {
    rsi: num(raw.rsi_14),
    macdState: typeof raw.macd_state === 'string' ? raw.macd_state : undefined,
    macdHistogram: num(raw.macd_histogram),
    volumeRatio: num(raw.volume_ratio),
    scoreDelta: num(raw.score_delta),
  };
}

/**
 * The day of the price read just now for a name: the live read of a scanned name, or the quote of one the scan does not
 * cover. Null when neither has a price and a day.
 */
function dayReadNow(symbol: string, signal: SignalRow | undefined, quote: MarketQuote | undefined): string | null {
  const price = signal ? (signal.sample ? null : signal.close) : quote?.price;
  const day = signal ? signal.priceDay : (quote?.sessionDate ?? listingDay(symbol, quote?.asOf));
  return typeof price === 'number' && price > 0 && day ? day : null;
}

/**
 * Whether the price read just now goes in place of a stored scan's: the day's move is that read's, so its price goes
 * beside it. Not when the scan is from a later day. Yahoo can send a finished session with no close, and the day before
 * would then undo a hit the scan has since found: the scan's price stays, and the move keeps its own day.
 */
function replacesScan(day: string | null, row: { symbol: string; candle_time: string } | null): boolean {
  const scanDay = row && listingDay(row.symbol, row.candle_time);
  return day !== null && !(scanDay && scanDay > day);
}

/**
 * The scan's state for a watched name, held to the gap on screen now: a hit whose price has moved back above the level
 * is no longer a hit, and "approaching" is the gap alone. A hit is never added here: only the scan finds one, and sends its alert.
 */
function stateAtGap(state: WatchlistRow['triggerState'], gap: number): WatchlistRow['triggerState'] {
  if (state === 'invalidated' || (state === 'triggered' && gap <= 0)) return state;
  if (gap > 0 && gap <= APPROACHING_WITHIN_PCT) return 'approaching';
  return state === 'missed' && gap > 15 ? state : 'not_ready';
}

function mapPortfolio(
  positions: PortfolioPositionRecord[],
  overlays: PortfolioOverlayRecord[],
  signalsBySymbol: Map<string, SignalRow>,
  quotes: Map<string, MarketQuote>,
  direct = false,
): PortfolioHolding[] {
  const overlayBySymbol = latestPerSymbol(overlays);
  // One overlay is written per lot. Value and gain are that lot's own, never another lot's of the same name.
  const overlayByLot = new Map<string, PortfolioOverlayRecord>();
  for (const record of overlays) {
    if (record.position_id && !overlayByLot.has(record.position_id)) overlayByLot.set(record.position_id, record);
  }

  const mapped = positions
    .filter((position) => position.is_active !== false)
    .map((position) => {
      const signal = signalsBySymbol.get(position.symbol);
      // A name added by hand has no shared signal: the worker scores it into the owner's own
      // overlay. An old overlay with no signal is left over from when the name was scanned - its
      // price and verdict are stale, so that row is price-only.
      const latest = overlayBySymbol.get(position.symbol) ?? null;
      const overlay = signal || isRecent(latest) ? latest : null;
      const scanned = signal != null || overlay != null;
      const readings = signal ? null : readingsFrom(overlay);
      // The scan's hourly score beside a signal read on daily prices: that signal's change belongs to another score.
      const otherPrices = overlay?.signal_score != null && signal != null && !isStoredRead(signal);
      const quote = quotes.get(position.symbol);
      const action = (overlay?.action_state ?? 'hold') as ActionState;
      const riskState = (overlay?.risk_state ?? 'neutral') as PortfolioHolding['riskState'];
      const suggestion = direct ? (ACTION_SUGGESTION[action] ?? action.replaceAll('_', ' ')) : RISK_READ[riskState];

      // No price is NaN (renders '-'), never the user's own buy price - that read as a
      // measured 0% P/L.
      const readDay = dayReadNow(position.symbol, signal, quote);
      const scanPrice = replacesScan(readDay, overlay) ? null : (overlay?.current_price ?? null);
      const measured = scanPrice ?? signal?.close ?? quote?.price ?? 0;
      const currentPrice = measured > 0 ? measured : Number.NaN;
      // Fee-inclusive, matching the worker overlay and the Solo builder - the fee-free
      // fallback overstated P/L until the overlay landed (2026-08-14 audit).
      const cost = position.average_buy_price * position.quantity + (position.brokerage_fee ?? 0);
      // Same freshness rule as the symbol overlay above: an old overlay with no shared signal is price-only.
      const lotRecord = overlayByLot.get(position.id) ?? null;
      // A lot edited after the scan that wrote its overlay (a quantity change, say) has a value the overlay
      // does not know: price x quantity until the next scan rewrites it, shared signal or not.
      const editedSince = lotRecord != null && position.updated_at != null && Date.parse(lotRecord.candle_time) < Date.parse(position.updated_at);
      const lotOverlay = (signal || isRecent(lotRecord)) && !editedSince && !replacesScan(readDay, lotRecord) ? lotRecord : null;
      const marketValue = lotOverlay?.market_value ?? currentPrice * position.quantity;
      // No cost saved: no gain, whatever the overlay worked out from a zero cost.
      const costed = position.average_buy_price > 0;
      const unrealisedPnl = costed ? (lotOverlay?.unrealised_pl ?? marketValue - cost) : Number.NaN;
      const unrealisedPnlPercent = costed ? (lotOverlay?.unrealised_pl_pct ?? (unrealisedPnl / cost) * 100) : Number.NaN;

      return {
        id: position.id,
        symbol: position.symbol,
        quantity: position.quantity,
        averagePrice: position.average_buy_price,
        currentPrice,
        marketValue,
        unrealisedPnl,
        unrealisedPnlPercent,
        portfolioWeight: lotOverlay?.portfolio_weight_pct ?? 0,
        signalScore: roundOrNull(overlay?.signal_score ?? signal?.score),
        ...(overlay?.signal_score != null || (signal && isKnown(signal.score) && isStoredRead(signal)) ? { hourlyScore: true as const } : {}),
        scoreDelta: otherPrices ? null : signal ? signal.scoreDelta : (readings?.scoreDelta ?? null),
        ...(otherPrices ? { changeLeftOut: true as const } : {}),
        signalStatus: (overlay?.signal_status ?? signal?.status ?? 'no_signal') as SignalStatus,
        actionState: action,
        rsi: signal?.rsi ?? readings?.rsi ?? 0,
        macdState: signal?.macdState ?? readings?.macdState ?? 'Not scanned',
        riskState,
        suggestedAction: scanned ? suggestion : 'Price only',
        scanned,
        currency: tradeCurrency(position.symbol, quote?.currency),
        // The quote's own time for a name the scan does not cover, as Solo keeps it: without it the day is not known.
        priceAsOf: overlay && scanPrice !== null ? overlay.candle_time : signal?.lastUpdated ?? quote?.asOf ?? null,
        ...(scanPrice === null && signal?.priceDay ? { priceBarDay: signal.priceDay, priceFinal: signal.priceFinal } : {}),
        ...(scanPrice === null && !signal && quote?.sessionDate ? { priceSessionDate: quote.sessionDate, priceSource: quote.source } : {}),
        // The quote that priced an unscanned name also carries its day's change. Without it here the book's move on
        // Home was blank for any account holding a name outside the scan list (24 Dec).
        ...(!signal ? { dayChangePct: dayMove(position.symbol, { quote })?.pct ?? null } : {}),
        // That move is the quote's, so its day is too, never the day of the scan's price beside it.
        ...(!signal && quote && scanPrice !== null ? { moveDay: { sessionDate: quote.sessionDate, asOf: quote.asOf } } : {}),
        explanation: explanationFromPayload(overlay?.explanation ?? null, action),
        purchaseDate: position.purchase_date,
        notes: position.notes,
        brokerageFee: position.brokerage_fee,
      };
    });

  return withPortfolioWeights(mapped);
}

function mapWatchlist(
  items: WatchlistItemRecord[],
  overlays: WatchlistOverlayRecord[],
  tickers: TickerSetting[],
  signalsBySymbol: Map<string, SignalRow>,
  quotes: Map<string, MarketQuote>,
  histories: Map<string, SplitHistory>,
): WatchlistRow[] {
  const overlayBySymbol = latestPerSymbol(overlays);
  const tickerBySymbol = new Map(tickers.map((ticker) => [ticker.symbol, ticker]));

  return items
    .filter((item) => item.is_active !== false)
    .map((item) => {
      const signal = signalsBySymbol.get(item.symbol);
      const latest = overlayBySymbol.get(item.symbol) ?? null;
      const overlay = signal || isRecent(latest) ? latest : null;
      const readings = signal ? null : readingsFrom(overlay);
      const ticker = tickerBySymbol.get(item.symbol);
      const scanState = (overlay?.watchlist_trigger_state ?? 'not_ready') as WatchlistRow['triggerState'];

      // No overlay row AND no fetched signal = nothing has been measured for this
      // symbol yet. The old zero defaults rendered '$0.00' as a quote and 'RSI 0.0' as
      // a reading on the account watchlist (2026-08-14 audit).
      const scanned = overlay != null || signal != null;
      const quote = quotes.get(item.symbol);
      const readDay = dayReadNow(item.symbol, signal, quote);
      const repriced = overlay?.current_price != null && replacesScan(readDay, overlay);
      const scanPrice = repriced ? null : (overlay?.current_price ?? null);
      const quoted = scanned && !repriced ? null : (quote?.price ?? null);
      const currentPrice = scanPrice ?? signal?.close ?? quoted ?? Number.NaN;
      const reading = item.target_price
        ? readLevel(item.symbol, item.target_price, item.target_price_set_at ?? laterDate(item.created_at, item.updated_at), histories.get(item.symbol) ?? null)
        : null;
      const level = reading ? reading.level : null;
      const startPrice = item.reference_price ? readLevel(item.symbol, item.reference_price, item.created_at, histories.get(item.symbol) ?? null).level : null;
      const unchecked = reading !== null && level === null;
      const distance = level !== null && Number.isFinite(currentPrice) ? ((currentPrice - level) / level) * 100 : Number.NaN;
      // A level changed since the scan wrote its overlay: the stored gap and state are about the old one.
      const moved = Boolean(item.target_price_set_at && overlay?.created_at && Date.parse(overlay.created_at) < Date.parse(item.target_price_set_at));
      // The scanner's state may have been reached against the level as typed, or at an earlier price: hold it to both as read here.
      let triggerState = scanState;
      if (unchecked) triggerState = scanState === 'invalidated' ? scanState : 'not_ready';
      else if (reading?.state === 'converted' || ((moved || repriced) && level !== null)) triggerState = stateAtGap(scanState, distance);
      return {
        ...(item.id ? { id: item.id } : {}),
        ...(item.movement_alert_pcts !== undefined ? { movementAlertPcts: watchMoveSteps(item) } : {}),
        ...(startPrice !== null ? { startPrice } : {}),
        symbol: item.symbol,
        companyName: ticker?.companyName ?? signal?.companyName ?? item.symbol,
        category: ticker?.category ?? ticker?.sector ?? 'Tracked',
        targetBuyZone: level ?? item.target_price ?? null,
        ...(reading?.note ? { levelNote: reading.note } : {}),
        ...(unchecked ? { levelUnchecked: true } : {}),
        currentPrice,
        dayChangePct: dayMove(item.symbol, signal ? { signal } : { quote: scanPrice === null || readDay ? quote : undefined })?.pct ?? null,
        ...(signal && scanPrice !== null ? { moveDay: { priceDay: signal.priceDay, priceFinal: signal.priceFinal, asOf: signal.lastUpdated } } : {}),
        ...(!signal && quote && readDay && scanPrice !== null ? { moveDay: { sessionDate: quote.sessionDate, asOf: quote.asOf } } : {}),
        distanceToTarget:
          reading?.state === 'as_set' && !moved && !repriced ? (overlay?.distance_to_target_price_pct ?? (quoted != null ? distance : Number.NaN)) : reading?.state === 'converted' || reading?.state === 'as_set' ? distance : Number.NaN,
        // The Setup column follows the same recomputed signal as the name page. The
        // owner's stored overlay still decides the alert, so expose that score too
        // when its scan basis differs instead of silently showing one as the other.
        signalScore: roundOrNull(signal?.score ?? overlay?.signal_score),
        ...(signal && isKnown(signal.score) && overlay?.signal_score != null && Math.round(overlay.signal_score) !== Math.round(signal.score)
          ? { alertScanScore: Math.round(overlay.signal_score) } : {}),
        ...(!signal && overlay?.signal_score != null ? { scanScoreOnly: true } : {}),
        scoreDelta: signal ? signal.scoreDelta : (readings?.scoreDelta ?? null),
        ...(signal?.priceFinal === false ? { scoreOpen: true, scoredThrough: signal.scoredThrough ?? null } : {}),
        signalStatus: (overlay?.signal_status ?? signal?.status ?? 'watchlist_setup') as SignalStatus,
        triggerState,
        ...(scannedAt(overlay) ? { ruleReadAt: scannedAt(overlay) } : {}),
        // NULL target -> the stated default (60), matching the Solo builder. 0 means
        // "triggered on every scan" per watchlist-rule.ts doctrine - a target the user
        // never set (2026-08-14 audit).
        targetSignalScore: item.target_signal_score ?? DEFAULT_TARGET_SIGNAL_SCORE,
        scanned,
        priceAsOf: overlay && scanPrice !== null ? overlay.candle_time : signal?.lastUpdated ?? quote?.asOf ?? null,
        ...(scanPrice === null && signal?.priceDay ? { priceBarDay: signal.priceDay, priceFinal: signal.priceFinal } : {}),
        ...((!scanned || repriced) && !signal && quote?.sessionDate ? { priceSessionDate: quote.sessionDate, priceSource: quote.source } : {}),
        rsi: signal?.rsi ?? readings?.rsi ?? Number.NaN,
        macdHistogram: signal?.macdHistogram ?? readings?.macdHistogram ?? Number.NaN,
        volumeRatio: signal?.volumeRatio ?? readings?.volumeRatio ?? Number.NaN,
        alertStatus: unchecked ? 'Not checked' : (TRIGGER_ALERT_STATUS[triggerState] ?? 'Dormant'),
        notes: item.notes ?? '',
        explanation: explanationFromPayload(overlay?.explanation ?? null, 'watch'),
      };
    });
}

/** Derive recent signal-change rows from the live signal set (largest moves first). */
function deriveSignalChanges(signals: SignalRow[]): SignalChange[] {
  return signals
    .map((signal) => ({ signal, label: signalChangeLabel(signal) }))
    .flatMap(({ signal, label }) => (label !== null && isKnown(signal.scoreDelta) && Math.abs(signal.scoreDelta) >= 1 ? [{ signal, label, delta: signal.scoreDelta }] : []))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 6)
    .map(({ signal, label, delta }) => ({
      symbol: signal.symbol,
      change: Math.round(delta),
      label,
      status: delta > 0 ? 'improving' : delta < 0 ? 'weakening' : 'neutral',
      at: signal.lastUpdated,
      read: {
        score: Math.round(signal.score!),
        was: Math.round(signal.score!) - Math.round(delta),
        ...(signal.scoredOn === 'daily' ? { basis: 'daily' as const, day: signal.scoredDay ?? null } : { basis: 'scan' as const }),
        status: signal.status,
        wasStatus: signal.previousStatus ?? null,
        momentum: momentumWords(signal.macdState),
      },
    }));
}

type DashboardClient = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/** One page of a read. A list of names under one page long is a single request. */
function onePage<T>(query: { limit(count: number): unknown; range(from: number, to: number): unknown }, from: number, to: number): Page<T> {
  return (from === 0 ? query.limit(POSTGREST_PAGE_SIZE) : query.range(from, to)) as Page<T>;
}

/**
 * A ticker's newest signal stops counting as "its signal" once it trails the freshest signal in
 * the universe by this much. Long enough to ride out a long weekend or a few failed fetches for
 * one name; short enough that a delisted ticker (still flagged active, last scored months ago)
 * is not ranked beside live ones.
 */
const STALE_SIGNAL_DAYS = 5;

/**
 * Every ticker with its newest signal, in one index-backed request.
 *
 * This replaced `stock_signals ... order by candle_time desc limit 80`, which was wrong twice:
 *
 *  - It dropped tickers. Every scan writes one signal per ticker at the same candle time, so the
 *    80 newest rows are 80 of that batch - and the universe had grown to 99. Nineteen scanned
 *    tickers were missing from every render, including holdings, which then read as "not scanned".
 *  - It was slow. No index leads with candle_time, so it scanned and sorted the whole table
 *    (69 MB, 1.5 s in the database) on every page that draws the shell.
 *
 * Asking per ticker instead rides the (symbol, timeframe, candle_time desc) index: one probe per
 * ticker, about 3 ms for the whole universe, and nothing can fall off the end of a limit: a list longer
 * than one page is read page by page (it stopped at 500 names, in order of symbol, with no error).
 */
export async function loadTickersWithLatestSignal(
  supabase: DashboardClient,
): Promise<Universe> {
  const embedded = (timeframe: string, symbols?: string[]) => fetchAllRows<TickerRecord>((from, to) => {
    const base = supabase
      .from('stock_tickers')
      .select(`${TICKER_COLUMNS}, stock_signals(${SIGNAL_COLUMNS})`)
      .eq('stock_signals.timeframe', timeframe);
    const query = (symbols ? base.in('symbol', symbols) : base)
      .order('symbol', { ascending: true })
      .order('candle_time', { referencedTable: 'stock_signals', ascending: false })
      .limit(1, { referencedTable: 'stock_signals' });
    return onePage<TickerRecord>(query, from, to);
  });

  const primary = await embedded(DEFAULT_SCAN_TIMEFRAME);
  if (!primary.complete) return loadTickersAndSignalsWithoutEmbed(supabase);

  const tickers = primary.rows;
  const signals = tickers.flatMap((ticker) => ticker.stock_signals ?? []);

  // Tickers scanned on another timeframe (none today) get the same one-probe read for theirs.
  const covered = new Set(signals.map((signal) => signal.symbol));
  const byOtherTimeframe = new Map<string, string[]>();
  for (const ticker of tickers) {
    const timeframe = ticker.scan_timeframe || DEFAULT_SCAN_TIMEFRAME;
    if (timeframe === DEFAULT_SCAN_TIMEFRAME || covered.has(ticker.symbol)) continue;
    byOtherTimeframe.set(timeframe, [...(byOtherTimeframe.get(timeframe) ?? []), ticker.symbol]);
  }
  for (const [timeframe, symbols] of byOtherTimeframe) {
    const extra = await embedded(timeframe, symbols);
    // Left out, these names would read as "no score". A read that failed is said as one.
    if (!extra.complete) return { tickers, signals: [], failed: true };
    for (const ticker of extra.rows) signals.push(...(ticker.stock_signals ?? []));
  }

  return withoutRetired(tickers, signals);
}

interface Universe {
  tickers: TickerRecord[];
  signals: SignalRecord[];
  /** Symbols switched off (is_active = false): Lyra no longer covers them. */
  retired?: string[];
  failed: boolean;
}

/**
 * A retired symbol outlives its company - ANSS went on returning a fund's price - and its old
 * signal rows stay in the table. Neither it nor its signals may reach any list.
 */
function withoutRetired(tickers: TickerRecord[], signals: SignalRecord[]): Universe {
  const retired = new Set(tickers.filter((ticker) => ticker.is_active === false).map((ticker) => ticker.symbol));
  return {
    tickers: tickers.filter((ticker) => !retired.has(ticker.symbol)),
    signals: dropStaleSignals(signals.filter((signal) => !retired.has(signal.symbol))),
    retired: [...retired],
    failed: false,
  };
}

/**
 * The pre-embed shape, kept for a database whose API has no stock_signals -> stock_tickers
 * relationship to embed through (the legacy sql/ schema created the table without the foreign
 * key). Sized from the universe so it cannot silently drop tickers the way a fixed limit did.
 */
async function loadTickersAndSignalsWithoutEmbed(
  supabase: DashboardClient,
): Promise<Universe> {
  const read = await fetchAllRows<TickerRecord>((from, to) =>
    onePage<TickerRecord>(supabase.from('stock_tickers').select(TICKER_COLUMNS).order('symbol', { ascending: true }), from, to));
  if (!read.complete) return { tickers: [], signals: [], failed: true };
  const tickers = read.rows;
  const signalsResult = await supabase
    .from('stock_signals')
    .select(SIGNAL_COLUMNS)
    .order('candle_time', { ascending: false })
    .limit(Math.max(200, tickers.length * 2));
  if (signalsResult.error) return { tickers, signals: [], failed: true };
  return withoutRetired(tickers, (signalsResult.data ?? []) as unknown as SignalRecord[]);
}

/** Keep signals within STALE_SIGNAL_DAYS of the freshest one; newest first, as the mappers expect. */
export function dropStaleSignals<T extends { candle_time: string }>(signals: T[]): T[] {
  const times = signals.map((signal) => new Date(signal.candle_time).getTime()).filter(Number.isFinite);
  if (times.length === 0) return [];
  const cutoff = Math.max(...times) - STALE_SIGNAL_DAYS * 86_400_000;
  return signals
    .filter((signal) => new Date(signal.candle_time).getTime() >= cutoff)
    .sort((a, b) => new Date(b.candle_time).getTime() - new Date(a.candle_time).getTime());
}

/** The most names one render will quote; a book larger than this shows '-' for the rest. */
const MAX_LIVE_QUOTES = 30;

/** Live quotes for the user's names the scanner does not cover. A missed quote is just absent. */
async function quoteUnscanned(
  symbols: string[],
  signalsBySymbol: Map<string, SignalRow>,
  retired: Set<string>,
): Promise<Map<string, MarketQuote>> {
  const wanted = [...new Set(symbols)]
    .filter((symbol) => !signalsBySymbol.has(symbol) && !retired.has(symbol))
    .slice(0, MAX_LIVE_QUOTES);
  const quotes = await Promise.all(wanted.map((symbol) => lookupMarketQuote(symbol).catch(() => null)));
  return new Map(wanted.flatMap((symbol, i) => (quotes[i]?.valid ? [[symbol, quotes[i]] as const] : [])));
}

/** Live mode, read failed: say so. Never the sample book - it reads as the user's own. */
function unavailableDashboard(): DashboardData {
  return {
    generatedFrom: 'supabase',
    mode: 'supabase',
    unavailable: true,
    latestRun: { ...NO_RUN, status: 'failed' },
    signals: [],
    alerts: [],
    tickers: [],
    portfolio: [],
    watchlist: [],
    signalChanges: [],
    scoreHistory: [],
    thresholds: demoDashboardData.thresholds,
  };
}

/**
 * The day's rate for a total across the two currencies: the European Central Bank's, the same one the portfolio frame
 * and every other total use. Null (the currencies stay apart) when it could not be read.
 */
async function bookFxRates(): Promise<FxRates | null> {
  // Asked for here and not at the top: the reader is marked server-only, and this file is also read by code tests.
  const rate = await import('@/lib/market/aud-per-usd-read').then(({ latestAudPerUsd }) => latestAudPerUsd({ forPage: true })).catch(() => null);
  if (!rate) return null;
  const asOf = new Date(`${rate.session}T00:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return { asOf, usdPer: { AUD: 1 / rate.rate }, source: `${RATES_CREDIT.name}, ${RATES_CREDIT.workedShort.charAt(0).toLowerCase()}${RATES_CREDIT.workedShort.slice(1)}` };
}

/** An empty signal row for a listed name the sample does not carry, to be filled in by the live read. It never reaches a screen unfilled. */
export function soloShellRow(symbol: string, companyName: string): SignalRow {
  return {
    // Unknown until the live read fills it in: null, never a 0 that could pass for a score.
    symbol, companyName, score: null, scoreDelta: null, status: 'no_signal', actionState: 'watch', lifecycleState: 'unchanged', signalType: 'Daily read',
    scoreBreakdown: { rsiScore: null, macdScore: null, priceLocationScore: null, trendScore: null, volumeScore: null },
    close: Number.NaN, priceChange1h: Number.NaN, priceChange1d: Number.NaN, rsi: Number.NaN, previousRsi: Number.NaN, rsiDelta: Number.NaN,
    macdHistogram: Number.NaN, previousMacdHistogram: Number.NaN, histDelta: Number.NaN, macdState: '', histogramSlope: Number.NaN,
    volumeRatio: Number.NaN, distanceFromLow: Number.NaN, priceVsSma20: Number.NaN, priceVsSma50: Number.NaN, priceVsSma200: Number.NaN,
    lastAlert: null, lastUpdated: '', explanation: { triggeredBecause: [], missingConfirmation: [], riskNotes: [], action: 'watch' },
    summary: { rsi: '', macd: '', volume: '', trend: '', price: '' },
  };
}

/**
 * A visitor on Look around: the tour's cookie and no session. A caller outside a request is not a visitor.
 * Nor is a session that could not be read (a refused read or refresh: 429, 401, 403): that reader may have an
 * account, and must never be shown the holdings kept on this device as if they had none.
 */
async function isLookingAround(userId: string | null, sessionError: { name?: string } | null | undefined): Promise<boolean> {
  if (userId) return false;
  if (sessionError && sessionError.name !== 'AuthSessionMissingError') return false;
  try {
    return (await cookies()).get('lyra_demo')?.value === '1';
  } catch {
    return false;
  }
}

async function loadDashboardData(history?: DashboardPriceHistory): Promise<DashboardData> {
  // Cookie-aware server client: RLS scopes private rows to the signed-in user. When
  // Supabase isn't configured we stay in demo mode.
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    // Solo mode still uses the public market snapshot, but it must never inherit the
    // sample user's private-looking portfolio, watchlist, alert history, or overlay
    // counts. Client surfaces layer this device's real local data over these signals.
    // A name on the listed catalogue that the sample does not carry is scored too when its own page asks:
    // Updates scores every listed name, so a page that said "Lyra does not score it" contradicted that list.
    // Its row is a blank shell the engine fills in; if the price read fails the row is dropped, never shown as a sample.
    const asked = history?.symbol?.toUpperCase();
    const listed = asked ? demoDashboardData.tickers.find((t) => t.symbol.toUpperCase() === asked && t.isActive !== false) : undefined;
    const carried = demoDashboardData.signals.some((row) => row.symbol.toUpperCase() === asked);
    const shell = listed && !carried ? [soloShellRow(listed.symbol, listed.companyName)] : [];
    const read = await applyLiveSignals(withListings([...demoDashboardData.signals, ...shell], demoDashboardData.tickers), 'demo', history);
    const signals = read.filter((row) => !(shell.length > 0 && row.symbol === shell[0]!.symbol && row.sample));
    // The day's rate, so a book in two currencies has one total on every screen, not just /portfolio.
    return { ...buildSoloMarketDashboard(demoDashboardData, signals), fx: await bookFxRates() };
  }

  try {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    // "No session" is a normal signed-out read. A check with no answer (no connection, too many requests) is not:
    // going on without a user would read no holdings and call that an empty book.
    if (!userData.user && !nobodySignedIn(userError)) return unavailableDashboard();
    const userId = userData.user?.id ?? null;

    // Named columns, not `*`: these run on every page that draws the shell, and every byte they
    // return is Supabase egress - the quota that has already taken this project down once.
    const alertsQuery = supabase.from('stock_alerts').select(ALERT_COLUMNS);
    const [universe, runsResult, alertsResult] = await Promise.all([
      loadTickersWithLatestSignal(supabase),
      // Only the scanner's own runs: the nightly digest and outcome jobs log to this table too,
      // and for a few minutes after each of them "the latest run" used to be a job that scans
      // nothing - so the header reported 0 tickers scanned.
      supabase
        .from('stock_scanner_runs')
        .select(RUN_COLUMNS)
        .eq('job_name', SCANNER_JOB_NAME)
        .order('started_at', { ascending: false })
        // Several, not one: the newest may be a scan still running, and a run the market-hours guard skipped scanned nothing; both are passed over below.
        .limit(10),
      // The explicit owner filter changes nothing a signed-in user can see (RLS is owner-only) -
      // it lets the read use the (user_id, created_at) index instead of sorting the whole table.
      (userId ? alertsQuery.eq('user_id', userId) : alertsQuery).order('created_at', { ascending: false }).limit(20),
    ]);

    if (universe.failed || runsResult.error || alertsResult.error) {
      return unavailableDashboard();
    }

    const retired = new Set(universe.retired ?? []);
    const tickers = mapTickers(universe.tickers);
    const signals = latestSignals(universe.signals, tickers);
    const pickedRun = pickLatestRun((runsResult.data ?? []) as unknown as RunRecord[]);
    const latestRun = { ...mapRun(pickedRun.record), ...(pickedRun.scanning ? { scanning: true } : {}) };
    const alerts = mapAlerts((alertsResult.data ?? []) as unknown as AlertRecord[]);

    // Recompute the signal brain from live prices ONCE, up front, and thread the SAME array into
    // everything downstream (the signal table, the changes board, and the portfolio/watchlist
    // overlays). Deriving any of them from the raw DB signals instead would let boards disagree
    // with the table on the same symbol's score/delta.
    // Never substitute the demo base on the live path: an empty stock_signals table
    // (fresh deploy, pre-first-scan, retention wipe) used to render fully-authored demo
    // rows under the green LIVE badge and feed the wire "live" change rows derived from
    // them (2026-08-14 audit). Empty is the truth; surfaces carry the empty state.
    const liveSignals = await applyLiveSignals(signals, 'db', history);
    const signalsBySymbol = new Map(liveSignals.map((signal) => [signal.symbol, signal]));

    // Live path: signal changes are derived from live signals or honestly EMPTY. The old
    // demo-substitution here put fabricated "NVDA score dropped" rows into the Live Wire
    // of real deployments with no sample tag (2026-08-11 audit) - empty is the truth.
    const signalChanges = liveSignals.length > 0 ? deriveSignalChanges(liveSignals) : [];

    // RLS already scopes private rows to the signed-in user; the explicit user_id
    // filter is belt-and-braces and also correct if RLS is ever disabled.
    const portfolioOverlayQuery = supabase
      .from('portfolio_signal_overlay')
      .select('*')
      .order('candle_time', { ascending: false })
      .limit(200);
    const watchlistOverlayQuery = supabase
      .from('watchlist_signal_overlay')
      .select('*')
      .order('candle_time', { ascending: false })
      .limit(200);
    const [positionsResult, portfolioOverlayResult, watchlistItemsResult, watchlistOverlayResult] = await Promise.all([
      userId
        ? supabase.from('portfolio_positions').select('*').eq('is_active', true).eq('user_id', userId)
        : supabase.from('portfolio_positions').select('*').eq('is_active', true),
      // Belt-and-braces user_id scope on the overlay reads too, matching the positions/items reads
      // above - so an unscoped .limit(200) can never surface another user's overlay rows if RLS is
      // ever disabled (audit V2: the overlay reads previously relied on RLS alone).
      userId ? portfolioOverlayQuery.eq('user_id', userId) : portfolioOverlayQuery,
      userId
        ? supabase.from('watchlist_items').select('*').eq('is_active', true).eq('user_id', userId)
        : supabase.from('watchlist_items').select('*').eq('is_active', true),
      userId ? watchlistOverlayQuery.eq('user_id', userId) : watchlistOverlayQuery,
    ]);

    // A book that could not be read is not an empty book. Nor is a scan of it that could not be read "no score" or
    // "not triggered": a name added by hand has its score, and every watched name its state, only there.
    if (positionsResult.error || watchlistItemsResult.error || portfolioOverlayResult.error || watchlistOverlayResult.error) return unavailableDashboard();

    const quotes = await quoteUnscanned(
      [
        ...((positionsResult.data ?? []) as PortfolioPositionRecord[]).map((row) => row.symbol),
        ...((watchlistItemsResult.data ?? []) as WatchlistItemRecord[]).map((row) => row.symbol),
      ],
      signalsBySymbol,
      retired,
    );

    // Both start from the user's own rows or nothing: the demo book belongs to the demo tour,
    // and an anonymous visitor's honest book is empty (2026-08-14 audit).
    const portfolio = (
      await withSplits(
        mapPortfolio(
          (positionsResult.data ?? []) as PortfolioPositionRecord[],
          ((portfolioOverlayResult.data ?? []) as PortfolioOverlayRecord[]).filter((row) => !retired.has(row.symbol)),
          signalsBySymbol,
          quotes,
          directCallsAllowed({ email: userData.user?.email, solo: false }),
        ),
        retired,
      )
    ).map((holding) => (retired.has(holding.symbol) ? { ...holding, retired: true, suggestedAction: 'No longer covered' } : holding));
    // A price saved with the name is only used to draw its moves, so it asks for nothing until those are sent.
    const histories = await splitHistories(
      ((watchlistItemsResult.data ?? []) as WatchlistItemRecord[]).filter((row) => (row.target_price || (WATCHLIST_ALERTS_SENT && row.reference_price)) && !retired.has(row.symbol)).map((row) => row.symbol),
    );
    const watchlist = mapWatchlist(
      (watchlistItemsResult.data ?? []) as WatchlistItemRecord[],
      // A leftover overlay row would put the dead symbol's price back on the watch row.
      ((watchlistOverlayResult.data ?? []) as WatchlistOverlayRecord[]).filter((row) => !retired.has(row.symbol)),
      tickers,
      signalsBySymbol,
      quotes,
      histories,
    );

    // What every surface needs to draw the same book total: the day's rate and the account's own currency and cash.
    const [fx, constraints] = await Promise.all([bookFxRates(), getUserConstraints().catch(() => null)]);
    return {
      generatedFrom: 'supabase',
      mode: 'supabase',
      ...((await isLookingAround(userId, userError)) ? { lookAround: true as const } : {}),
      fx,
      // Null is "none saved". One that could not be read is left out, as it is for someone signed out.
      baseCurrency: constraints && !constraints.unread ? (constraints.baseCurrency ?? null) : undefined,
      cashAvailable: typeof constraints?.cashAvailable === 'number' ? constraints.cashAvailable : undefined,
      maxPositionPct: constraints?.maxPositionSizePct ?? undefined,
      latestRun,
      signals: liveSignals,
      alerts,
      tickers,
      retiredSymbols: [...retired],
      portfolio,
      watchlist,
      signalChanges,
      scoreHistory: [],
      thresholds: demoDashboardData.thresholds,
    };
  } catch {
    return unavailableDashboard();
  }
}

/** One read of the dashboard per request: a page and the components it renders share it. */
export const getDashboardData = cache(loadDashboardData);

/**
 * The sample portfolio for a visitor on Look around, and null for everyone else. It is read as an account's rows are:
 * the scan's price or a quote, the share splits, the weights. It is never put in `data.portfolio`: Ask, Updates,
 * Calendar and Charts read that as what the reader holds, and nobody holds this. A page that draws it says it is a sample.
 */
export const getSampleBook = cache(async (): Promise<PortfolioHolding[] | null> => {
  const data = await getDashboardData();
  if (!data.lookAround) return null;
  const signalsBySymbol = new Map(data.signals.map((signal) => [signal.symbol, signal]));
  const retired = new Set(data.retiredSymbols ?? []);
  const lots = SAMPLE_LOTS.map((lot): PortfolioPositionRecord => ({
    id: `sample-${lot.symbol}`,
    symbol: lot.symbol,
    quantity: lot.quantity,
    average_buy_price: lot.averageBuyPrice,
    brokerage_fee: lot.brokerageFee,
    purchase_date: lot.purchaseDate,
    notes: null,
    is_active: true,
  }));
  const quotes = await quoteUnscanned(lots.map((lot) => lot.symbol), signalsBySymbol, retired);
  const rows = await withSplits(mapPortfolio(lots, [], signalsBySymbol, quotes), retired);
  // No row id: there is no stored row for a page to change or remove.
  // Nobody bought these, so a split's note never says "you" or "your shares".
  return rows.map((holding) => ({ ...holding, id: null, ...(holding.splitNote ? { splitNote: `${holding.symbol} has split since it was bought.` } : {}) }));
});

/**
 * The sample watchlist for a visitor on Look around, and null for everyone else: a few real names at Lyra's own
 * prices and scores, with no level of anyone's. Kept apart from `data.watchlist` as the sample portfolio is from the book.
 */
export const getSampleWatchlist = cache(async (): Promise<WatchlistRow[] | null> => {
  const data = await getDashboardData();
  if (!data.lookAround) return null;
  const signalsBySymbol = new Map(data.signals.map((signal) => [signal.symbol, signal]));
  const retired = new Set(data.retiredSymbols ?? []);
  // With no row id, a page has nothing to edit or remove.
  const items = SAMPLE_WATCH.filter((symbol) => !retired.has(symbol)).map((symbol): WatchlistItemRecord => ({ id: '', symbol, target_price: null, target_signal_score: null, notes: null, is_active: true }));
  const quotes = await quoteUnscanned(items.map((item) => item.symbol), signalsBySymbol, retired);
  return mapWatchlist(items, [], data.tickers, signalsBySymbol, quotes, new Map());
});
