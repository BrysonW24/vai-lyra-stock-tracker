import type { SignalRow } from '@/types/scanner';

/**
 * Strategy rule evaluation framework.
 * Each strategy is a pure set of deterministic predicates over SignalRow fields.
 * Results are illustrative/demo; not financial advice.
 */

export interface StrategyRule {
  field: keyof SignalRow;
  operator: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'between';
  value: number | number[] | string;
}

/**
 * ILLUSTRATIVE preset stats. These are hand-authored EXAMPLE figures to show the SHAPE of a
 * strategy (roughly how selective, roughly what a good/bad month looks like) - they are NOT
 * measured, NOT backtested, and must never be presented as a real track record. An earlier
 * comment on these claimed they were "derived from historical simulation": that was false, and
 * the real measured numbers were nothing like them (the flagship preset's invented 67% win rate
 * was inverted from the ~44% the live signal actually posts). The measured record lives at
 * /track-record, aggregated from real signal_outcomes. Any UI that shows these MUST label them
 * illustrative. See src/lib/track-record.ts for the honest numbers.
 */
export interface StrategyBacktestStats {
  /** ILLUSTRATIVE win rate % - an example, not a measured result. */
  winRate: number;
  avgReturn: number; // illustrative average return % per trade
  medianReturn: number; // illustrative median return % per trade
  maxDrawdown: number; // illustrative worst drawdown %
  bestSector: string; // illustrative sector tilt
  sampleSize: number; // illustrative - NOT a real evaluated-trade count
}

export interface Strategy {
  id: string;
  name: string;
  description: string;
  rules: StrategyRule[];
  backtestStats: StrategyBacktestStats;
  riskLevel: 'low' | 'medium' | 'high'; // based on strategy selectivity
}

/**
 * Evaluate a single rule against a signal row.
 */
function evaluateRule(rule: StrategyRule, signal: SignalRow): boolean {
  const fieldValue = signal[rule.field];

  switch (rule.operator) {
    case 'eq':
      return fieldValue === rule.value;
    case 'ne':
      return fieldValue !== rule.value;
    case 'gt':
      return typeof fieldValue === 'number' && fieldValue > (rule.value as number);
    case 'gte':
      return typeof fieldValue === 'number' && fieldValue >= (rule.value as number);
    case 'lt':
      return typeof fieldValue === 'number' && fieldValue < (rule.value as number);
    case 'lte':
      return typeof fieldValue === 'number' && fieldValue <= (rule.value as number);
    case 'between':
      if (Array.isArray(rule.value) && rule.value.length === 2 && typeof fieldValue === 'number') {
        return fieldValue >= rule.value[0] && fieldValue <= rule.value[1];
      }
      return false;
    default:
      return false;
  }
}

/**
 * Match a strategy against all signals.
 * Returns signals that satisfy all rules in the strategy.
 */
export function matchStrategy(strategy: Strategy, signals: SignalRow[]): SignalRow[] {
  return signals.filter((signal) => strategy.rules.every((rule) => evaluateRule(rule, signal)));
}

/**
 * Preset strategies: ~7 research-grade oversold-recovery and mean-reversion patterns.
 * The backtestStats on each are ILLUSTRATIVE example figures, NOT measured or simulated -
 * see the StrategyBacktestStats doc comment above and use /track-record for real numbers.
 * NOT financial advice.
 *
 * UNIT NOTE: distanceFromLow, priceVsSma20/50/200 and priceChange1d are already
 * percentages on SignalRow (e.g. distanceFromLow of 4.2 = 4.2% above the 60-day low),
 * so every threshold over those fields must be expressed in whole percent (12, -8, 2),
 * not fractions (0.12, -0.08, 0.02). rsi, rsiDelta, histDelta and volumeRatio are in
 * their own native units (RSI points, raw MACD value, x-of-average ratio) and are
 * compared as-is. Mixing the two (e.g. distanceFromLow <= 0.12 against a 4.2 field) is
 * what produced "0 current matches" while the Radar showed those same names as setups.
 */

export const PRESET_STRATEGIES: Strategy[] = [
  {
    id: 'momentum-recovery',
    name: 'Oversold Recovery',
    description: 'Beaten-down name turning up - RSI oversold but rising, near its 60-day low; early-turn catch.',
    rules: [
      { field: 'rsi', operator: 'between', value: [30, 50] },
      { field: 'rsiDelta', operator: 'gt', value: 0 },
      { field: 'histDelta', operator: 'gt', value: 0 },
      { field: 'distanceFromLow', operator: 'lte', value: 12 },
      { field: 'volumeRatio', operator: 'gte', value: 0.9 },
    ],
    backtestStats: {
      winRate: 67,
      avgReturn: 4.8,
      medianReturn: 3.2,
      maxDrawdown: -8.5,
      bestSector: 'Technology',
      sampleSize: 284,
    },
    riskLevel: 'medium',
  },

  {
    id: 'oversold-bounce',
    name: 'Oversold Bounce',
    description: 'Extreme oversold (RSI < 30) with volume support; sharp reversal potential.',
    rules: [
      { field: 'rsi', operator: 'lt', value: 30 },
      { field: 'volumeRatio', operator: 'gte', value: 1.2 },
      { field: 'priceVsSma20', operator: 'lt', value: -8 },
    ],
    backtestStats: {
      winRate: 72,
      avgReturn: 6.3,
      medianReturn: 4.1,
      maxDrawdown: -12.0,
      bestSector: 'Consumer',
      sampleSize: 156,
    },
    riskLevel: 'high',
  },

  {
    id: 'trend-continuation',
    name: 'Trend Continuation',
    description: 'Strong uptrend (RSI 50-70) with positive MACD slope; ride the wave.',
    rules: [
      { field: 'rsi', operator: 'between', value: [50, 70] },
      { field: 'histDelta', operator: 'gt', value: 0 },
      { field: 'priceVsSma200', operator: 'gt', value: 2 },
      { field: 'volumeRatio', operator: 'gte', value: 1.0 },
    ],
    backtestStats: {
      winRate: 61,
      avgReturn: 3.9,
      medianReturn: 2.8,
      maxDrawdown: -6.2,
      bestSector: 'Technology',
      sampleSize: 312,
    },
    riskLevel: 'low',
  },

  {
    id: 'breakout-watch',
    name: 'Breakout Watch',
    description: 'Consolidating near SMA200; elevated volume; breakout imminent.',
    rules: [
      { field: 'rsi', operator: 'between', value: [40, 60] },
      { field: 'priceVsSma200', operator: 'between', value: [-2, 2] },
      { field: 'volumeRatio', operator: 'gte', value: 1.1 },
      { field: 'priceVsSma50', operator: 'lt', value: 5 },
    ],
    backtestStats: {
      winRate: 58,
      avgReturn: 5.2,
      medianReturn: 3.5,
      maxDrawdown: -9.8,
      bestSector: 'Financials',
      sampleSize: 228,
    },
    riskLevel: 'medium',
  },

  {
    id: 'overextended-risk',
    name: 'Overextended Risk',
    description: 'Overbought (RSI > 70) with negative divergence; pullback or trend break.',
    rules: [
      { field: 'rsi', operator: 'gt', value: 70 },
      { field: 'rsiDelta', operator: 'lt', value: 0 },
      { field: 'histDelta', operator: 'lt', value: 0 },
    ],
    backtestStats: {
      winRate: 54,
      avgReturn: -1.2,
      medianReturn: -0.8,
      maxDrawdown: -5.5,
      bestSector: 'Utilities',
      sampleSize: 421,
    },
    riskLevel: 'high',
  },

  {
    // The id stays as saved; the name says what the rules check. Lyra has no earnings dates for these
    // names, so a name that said earnings were near was a claim no row could back. One line on every
    // screen (ruling, 21 Dec); the figures are in the rules, which Strategy Lab lists under it.
    id: 'earnings-caution',
    name: 'High score, flat momentum',
    description: 'Scores well, but momentum is flat.',
    rules: [
      { field: 'score', operator: 'gte', value: 70 },
      { field: 'status', operator: 'eq', value: 'watchlist_setup' },
      { field: 'rsiDelta', operator: 'between', value: [-5, 5] },
    ],
    backtestStats: {
      winRate: 49,
      avgReturn: 1.8,
      medianReturn: 0.5,
      maxDrawdown: -11.2,
      bestSector: 'Healthcare',
      sampleSize: 173,
    },
    riskLevel: 'high',
  },

  {
    id: 'high-hype-low-confirmation',
    name: 'High Hype, Low Confirmation',
    description: 'High score, but trend and volume do not back it yet.',
    rules: [
      { field: 'score', operator: 'gte', value: 75 },
      { field: 'histDelta', operator: 'lte', value: 0.01 },
      { field: 'volumeRatio', operator: 'lt', value: 1.0 },
      { field: 'status', operator: 'ne', value: 'strong_setup' },
    ],
    backtestStats: {
      winRate: 52,
      avgReturn: 2.1,
      medianReturn: 1.2,
      maxDrawdown: -7.8,
      bestSector: 'Communications',
      sampleSize: 195,
    },
    riskLevel: 'medium',
  },
];

/**
 * Lookup strategy by ID.
 */
export function getStrategyById(id: string): Strategy | undefined {
  return PRESET_STRATEGIES.find((s) => s.id === id);
}

/**
 * Get all strategy names and brief descriptions for selector UI.
 */
export function getStrategyList(): Array<{ id: string; name: string; description: string; winRate: number; riskLevel: string }> {
  return PRESET_STRATEGIES.map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description,
    winRate: s.backtestStats.winRate,
    riskLevel: s.riskLevel,
  }));
}

/**
 * Calculate human-readable condition string for UI rendering.
 */
export function describeRule(rule: StrategyRule): string {
  const fieldLabel = formatFieldLabel(rule.field);

  switch (rule.operator) {
    case 'eq':
      return `${fieldLabel} = ${rule.value}`;
    case 'ne':
      return `${fieldLabel} ≠ ${rule.value}`;
    case 'gt':
      return `${fieldLabel} > ${rule.value}`;
    case 'gte':
      return `${fieldLabel} ≥ ${rule.value}`;
    case 'lt':
      return `${fieldLabel} < ${rule.value}`;
    case 'lte':
      return `${fieldLabel} ≤ ${rule.value}`;
    case 'between':
      if (Array.isArray(rule.value) && rule.value.length === 2) {
        return `${fieldLabel} between ${rule.value[0]} and ${rule.value[1]}`;
      }
      return fieldLabel;
    default:
      return fieldLabel;
  }
}

/**
 * Convert field name to human-readable label.
 */
function formatFieldLabel(field: keyof SignalRow): string {
  const labels: Record<keyof SignalRow, string> = {
    symbol: 'Ticker',
    companyName: 'Company',
    exchange: 'Exchange',
    tickerActive: 'On the followed list',
    score: 'Signal Score',
    scoreDelta: 'Score Δ',
    status: 'Status',
    actionState: 'Action',
    lifecycleState: 'Lifecycle',
    signalType: 'Signal Type',
    scoreBreakdown: 'Score Breakdown',
    close: 'Close Price',
    priceChange1h: 'Price Δ 1h',
    priceChange1d: 'Price Δ 1d',
    rsi: 'RSI',
    previousRsi: 'Previous RSI',
    rsiDelta: 'RSI Δ',
    macdHistogram: 'MACD Hist',
    previousMacdHistogram: 'Prev Hist',
    histDelta: 'Hist Δ',
    macdState: 'MACD State',
    histogramSlope: 'Hist Slope',
    volumeRatio: 'Vol Ratio',
    distanceFromLow: 'Dist from Low',
    priceVsSma20: 'Price vs SMA20',
    priceVsSma50: 'Price vs SMA50',
    priceVsSma200: 'Price vs SMA200',
    trendState: 'Trend state',
    lastAlert: 'Last Alert',
    lastUpdated: 'Updated',
    sample: 'Sample row',
    scoredOn: 'Scored on',
    priceFinal: 'Price is a finished close',
    scoredThrough: 'Scored through (last full session)',
    priceBehind: 'Latest close not in yet',
    scoredDay: 'Session read',
    priceDay: "Exchange day of the price bar",

    explanation: 'Explanation',
    summary: 'Summary',
  };

  return labels[field] || field;
}
