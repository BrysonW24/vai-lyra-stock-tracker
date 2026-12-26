export type SignalStatus =
  | 'strong_setup'
  | 'watchlist_setup'
  | 'no_signal'
  | 'weakening'
  | 'invalidated'
  | 'overextended';

export type ScannerRunStatus = 'running' | 'success' | 'failed' | 'skipped';

export type ActionState = 'buy_review' | 'watch' | 'hold' | 'do_not_add' | 'trim_review' | 'sell_review' | 'invalidated';

export type LifecycleState = 'new_signal' | 'continuing' | 'upgraded' | 'downgraded' | 'invalidated' | 'recovered' | 'unchanged';

/** The worker's trend states (derived_features.trend_state), shared by both engines. */
export type TrendState = 'short_term_recovery' | 'above_long_trend' | 'near_long_trend' | 'below_long_trend' | 'broken_trend';

export interface SignalExplanation {
  triggeredBecause: string[];
  missingConfirmation: string[];
  riskNotes: string[];
  action: ActionState;
  /**
   * The engine's plain read, up to three sentences with the headline first (workers/stock_scanner/plain_read.py,
   * src/lib/engine-read.ts). A fixed rule, no AI. Absent on rows written before the engine wrote it.
   */
  plainRead?: string[];
}

/** The five parts of a score. A part the engine did not store is null, never a 0 bar. */
export interface ScoreBreakdown {
  rsiScore: number | null;
  macdScore: number | null;
  priceLocationScore: number | null;
  trendScore: number | null;
  volumeScore: number | null;
}

export interface SignalRow {
  symbol: string;
  companyName: string;
  /** The exchange Lyra holds for the name, as stored. Absent when the row was not built from the ticker list. */
  exchange?: string | null;
  /** False when the ticker list marks the name inactive. Absent when unknown. */
  tickerActive?: boolean;
  /** null = the engine stored no score: say "no score yet", never 0. */
  score: number | null;
  /** null = nothing to compare with (a first scan, or no score): say "first scan", never "+0" or "flat". */
  scoreDelta: number | null;
  status: SignalStatus;
  /** The status of the bar before, from the same recompute. Absent on a stored row, which keeps only its lifecycle word. */
  previousStatus?: SignalStatus | null;
  actionState: ActionState;
  lifecycleState: LifecycleState;
  signalType: string;
  scoreBreakdown: ScoreBreakdown;
  close: number;
  priceChange1h: number;
  /** The latest session's move in percent, against the session before it. NaN when that is not known, never 0. */
  priceChange1d: number;
  rsi: number;
  previousRsi: number;
  rsiDelta: number;
  macdHistogram: number;
  previousMacdHistogram: number;
  histDelta: number;
  macdState: string;
  histogramSlope: number;
  volumeRatio: number;
  distanceFromLow: number;
  priceVsSma20: number;
  priceVsSma50: number;
  priceVsSma200: number;
  /**
   * The engine's trend state (derived_features.trend_state, src/lib/engine-read.ts): from the 20, 50 and 200
   * averages of the bars the row was scored on. Null or absent when the engine did not store one.
   */
  trendState?: TrendState | null;
  lastAlert: string | null;
  lastUpdated: string;
  /**
   * True when this row is the AUTHORED SAMPLE the no-account screen keeps on display because the
   * live recompute for this name failed (applyLiveSignals, base 'demo'). Its figures are not
   * today's: nothing that speaks for the engine - chat grounding, the figures-only answer, a
   * published update - may present them as live.
   */
  sample?: boolean;
  /**
   * Which bars the score, its change and the lifecycle were read from. 'daily' = the live recompute
   * on daily bars (src/lib/live-signals.ts, range=1y interval=1d); absent = the worker's stored
   * hourly scan row, kept when that recompute failed (the row is left untouched).
   */
  scoredOn?: 'daily' | 'hourly';
  /** True when the price is a finished session's close; false or absent while that session is still open. */
  priceFinal?: boolean;
  /**
   * Set only while the session is open: the exchange's session day (YYYY-MM-DD) of the last full day the
   * score, status, volume and every other engine field were read from. The price and the day's change are live.
   */
  scoredThrough?: string | null;
  /**
   * True when the newest session has closed but its close has not come in yet, so every figure is the
   * day before's (scoredThrough names it). Row 629.
   */
  priceBehind?: boolean;
  /** The exchange's session day (YYYY-MM-DD) of the bar the score was read from, where the read knows it. Row 639. */
  scoredDay?: string | null;
  /** Exchange day of the latest price bar, which can be newer than the scored bar. */
  priceDay?: string | null;
  explanation: SignalExplanation;
  summary: {
    rsi: string;
    macd: string;
    volume: string;
    trend: string;
    price: string;
  };
}

export interface ScannerRun {
  jobName: string;
  timeframe: string;
  status: ScannerRunStatus;
  startedAt: string;
  finishedAt: string;
  tickersScanned: number;
  candlesSaved: number;
  indicatorsSaved: number;
  signalsCreated: number;
  portfolioOverlaysCreated: number;
  watchlistOverlaysCreated: number;
  alertsSent: number;
  /** Counts from one successful public scanner run; absent for old, failed or skipped runs. */
  coverage?: { listed: number; scored: number; priceOnly: number } | null;
  /**
   * The names that run read and gave no score, from its own record: too little price history, or held back or not
   * read. They have no stored row (the database keeps only scored ones). Null when the run did not record them.
   */
  unscored?: { tooLittleData: string[]; other: string[] } | null;
  /** A newer scan has started and not finished: every figure above is from the last finished run. */
  scanning?: boolean;
}

export interface AlertRow {
  symbol: string;
  channel: string;
  alertType: string;
  message: string;
  score: number | null;
  previousScore: number | null;
  payload: Record<string, unknown> | null;
  sentStatus: string;
  sentAt: string | null;
  createdAt: string;
}

export interface TickerSetting {
  symbol: string;
  companyName: string;
  sector: string;
  industry: string;
  category: string;
  exchange: string;
  isActive: boolean;
  /** False for a name on file that the hourly scan skips (added by hand). Absent means scanned. */
  scanEnabled?: boolean;
}

export interface ScorePoint {
  label: string;
  score: number;
  rsi: number;
  histogram: number;
}

export interface PortfolioHolding {
  /** DB row id for account-backed holdings (enables per-row delete); null for Solo/demo rows,
   *  which are removed by symbol from browser-local storage instead. */
  id?: string | null;
  symbol: string;
  quantity: number;
  averagePrice: number;
  currentPrice: number;
  marketValue: number;
  unrealisedPnl: number;
  unrealisedPnlPercent: number;
  /** Set while this holding's share splits are being read, or when they could not be read. */
  splitCheck?: 'pending' | 'failed';
  portfolioWeight: number;
  /** The score is the scan's own, from hourly prices, not the daily one the name's page shows. */
  hourlyScore?: true;
  /** The only change read is a daily score's and the score is hourly, so there is none to show. Not a first scan. */
  changeLeftOut?: true;
  /** Set instead of portfolioWeight when two currencies are held: the weight within this holding's own. */
  currencyWeight?: number;
  /** null = no score for this name (not scanned, or the engine stored none): never shown as 0. */
  signalScore: number | null;
  /** null = a first scan, or no score: never "+0" or "flat". */
  scoreDelta: number | null;
  signalStatus: SignalStatus;
  actionState: ActionState;
  rsi: number;
  macdState: string;
  /** Quote currency; absent means USD. */
  currency?: string;
  /** Set when a share split changed, or hid, this holding's figures (lib/holding-splits.ts). */
  splitNote?: string;
  /** The share count cannot be told across a split, so there is no value or gain: not an unread price or a missing cost. */
  splitUnclear?: boolean;
  /** False when the symbol sits outside the scanned universe. The
   *  signal-derived fields above are then structural placeholders, and every surface
   *  must render them as "not scanned" - never as a measured 0 (RSI 0.0 reads as an
   *  extreme oversold reading; 2026-08-11 audit). Absent = scanned. */
  scanned?: boolean;
  /** Stamp of the newest bar or quote behind currentPrice (row 517); absent when there is none. */
  priceAsOf?: string | null;
  priceBarDay?: string | null;
  priceFinal?: boolean;
  priceSessionDate?: string;
  priceSource?: string;
  /**
   * The change over the name's latest session, in percent, from the quote that priced a name the scan does not
   * cover. Null or absent is not known, never 0. A scanned name's change is on its signal.
   */
  dayChangePct?: number | null;
  /** The session that move is from, when it is not the price's: the price is the stored scan's, the move the quote's. */
  moveDay?: { sessionDate?: string; asOf?: string | null };
  /** Lyra no longer covers the name, so the row has no price and no value. */
  retired?: boolean;
  riskState: 'low_risk' | 'neutral' | 'watch' | 'elevated_risk' | 'invalidated' | 'overextended' | 'opportunity';
  suggestedAction: string;
  explanation: SignalExplanation;
  purchaseDate?: string | null;
  notes?: string | null;
  brokerageFee?: number | null;
}

export interface WatchlistRow {
  /** Signed move sizes from the saved rule. Absent when the source did not return them. */
  movementAlertPcts?: number[];
  /** The price saved when the name was added, in today's shares: what its moves are measured from. Absent when none was saved, or a split leaves it in doubt. */
  startPrice?: number;
  /** The account's row, for edit and remove. Absent in Solo and the demo. */
  id?: string;
  symbol: string;
  companyName: string;
  category: string;
  /** Explicit buy-price target, or null when the rule watches on signal score only (never
   *  the current price masquerading as a target - the 2026-07-27 audit V4 fix). */
  targetBuyZone: number | null;
  /** Set when a share split touches the level (level-splits.ts). */
  levelNote?: string;
  /** The level could not be checked: no trigger and no distance, and targetBuyZone is what was typed. */
  levelUnchecked?: boolean;
  currentPrice: number;
  /** The day's change in percent, or null when there is no day change yet (one daily bar, or no quote). */
  dayChangePct?: number | null;
  /** The session that move is from, when it is not the price's: an account row's price is its alert scan's, its move the signal's. */
  moveDay?: { priceDay?: string | null; priceFinal?: boolean; sessionDate?: string; asOf?: string | null };
  distanceToTarget: number;
  /** null = no score for this name (not scanned, or the engine stored none): never shown as 0. */
  signalScore: number | null;
  /** The worker's stored score used by an account watch alert when it differs from the name-page score. */
  alertScanScore?: number;
  /** A hand-added account name can have only its personal scan overlay, with no shared name-page score. */
  scanScoreOnly?: boolean;
  /** null = a first scan, or no score: never "+0" or "flat". */
  scoreDelta: number | null;
  /** True while the session is open: the score is a finished day's, beside a live price (see scoredThrough). */
  scoreOpen?: boolean;
  /** The exchange session day (YYYY-MM-DD) that score was judged on; null when it could not be read. */
  scoredThrough?: string | null;
  signalStatus: SignalStatus;
  triggerState: 'not_ready' | 'approaching' | 'triggered' | 'missed' | 'invalidated';
  /**
   * When the scan that last wrote triggerState ran: its own time, which the worker keeps with the row.
   * Absent on a row written before the worker kept it. An account's rows only: Solo works its state out on the page.
   */
  ruleReadAt?: string | null;
  targetSignalScore: number;
  /** False when the symbol has no overlay row and no fetched signal - the numeric
   *  fields are then structural placeholders (NaN price/metrics) and every surface
   *  must render "not scanned" instead of measured-looking zeros (2026-08-14 audit).
   *  Absent = scanned. */
  scanned?: boolean;
  /** Stamp of the newest bar or quote behind currentPrice (row 517); absent when there is none. */
  priceAsOf?: string | null;
  priceBarDay?: string | null;
  priceFinal?: boolean;
  priceSessionDate?: string;
  priceSource?: string;
  rsi: number;
  macdHistogram: number;
  volumeRatio: number;
  alertStatus: string;
  notes: string;
  explanation: SignalExplanation;
}

export interface SignalChange {
  symbol: string;
  change: number;
  label: string;
  status: 'improving' | 'weakening' | 'neutral';
  at: string;
  /** The figures behind the change, for the wire's row and its opened view. Absent on the authored examples. */
  read?: SignalChangeRead;
}

export interface SignalChangeRead {
  score: number;
  /** The score before the change. */
  was: number;
  /** What `was` is measured against: a daily recompute's day before, or a stored row's scan before. */
  basis: 'daily' | 'scan';
  /** A daily score only: the exchange's day (YYYY-MM-DD) whose close it was read from. Null when the read does not know it. */
  day?: string | null;
  status: SignalStatus;
  /** Null when the row does not hold it: say nothing, never "no change". */
  wasStatus: SignalStatus | null;
  /** The engine's momentum state in plain words ("Improving but has not confirmed"). */
  momentum?: string;
}

export interface DashboardData {
  generatedFrom: 'supabase' | 'demo';
  /** The day's exchange rate, the account currency and cash behind the book total - the same on every surface (row 297). */
  fx?: import('@/lib/portfolio-totals').FxRates | null;
  /** The currency the reader saved; null when signed in with none saved (never assumed to be US dollars). */
  baseCurrency?: string | null;
  cashAvailable?: number;
  /** The most of the book one name may be, as the account saved it. Read it through lib/size-limit. */
  maxPositionPct?: number;
  /**
   * Explicit render mode so surfaces stop re-deriving Solo from isSupabaseConfigured() alone
   * (audit V2): 'demo' = no keys / sample book, 'solo' = device-local (Supabase absent, user's own
   * data lives in the browser), 'supabase' = signed-in account. A configured-but-erroring deploy
   * stays 'supabase' with `unavailable` set.
   */
  mode: 'demo' | 'solo' | 'supabase';
  /** Live mode only: a read failed, so every list is empty and surfaces must say "data
   *  unavailable" - never "you have none", and never sample rows. */
  unavailable?: boolean;
  /** Live mode only: a visitor on Look around, with no account. The market is real and `portfolio` is empty:
   *  what they hold is kept on their device, so a surface reads it there. */
  lookAround?: true;
  latestRun: ScannerRun;
  signals: SignalRow[];
  alerts: AlertRow[];
  tickers: TickerSetting[];
  /** Live mode: symbols Lyra has switched off. They are in no list above. */
  retiredSymbols?: string[];
  portfolio: PortfolioHolding[];
  watchlist: WatchlistRow[];
  signalChanges: SignalChange[];
  scoreHistory: ScorePoint[];
  thresholds: {
    alert: number;
    watchlist: number;
    signalChange: number;
  };
}
