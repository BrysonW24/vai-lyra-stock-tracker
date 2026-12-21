import type { SignalRow, SignalStatus } from '@/types/scanner';
import { statusLabel } from '@/lib/format';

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
  /** The longer line the setup picker falls back to and the assistant reads. */
  description: string;
  /** The rule set in a few words, for a list. Says only what its rules check. */
  short: string;
  /** The same in one sentence, over the rules themselves. */
  about: string;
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
    short: 'Beaten-down, turning up',
    about: 'Beaten-down names showing an early turn.',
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
    short: 'Extreme oversold',
    about: 'Extreme oversold names.',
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
    short: 'Strong uptrend, momentum rising',
    about: 'Names in a strong uptrend, with momentum rising.',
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
    short: 'Near its 200-day average, volume up',
    about: 'Names near their 200-day average, with volume above usual.',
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
    short: 'Overbought, stretched',
    about: 'Overbought names with momentum falling.',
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
    short: 'Scores well, but momentum is flat.',
    about: 'Scores well, but momentum is flat.',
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
    short: 'High score, but trend and volume do not back it yet.',
    about: 'High score, but trend and volume do not back it yet.',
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

/** What a moving average is called on screen. */
const AVERAGE: Partial<Record<keyof SignalRow, string>> = {
  priceVsSma20: '20-day average',
  priceVsSma50: '50-day average',
  priceVsSma200: '200-day average',
};

/** The bounds of a rule, whichever way it is written. null: open on that side. */
function boundsOf(rule: StrategyRule): { low: number | null; high: number | null } {
  if (Array.isArray(rule.value)) return { low: rule.value[0] ?? null, high: rule.value[1] ?? null };
  const value = Number(rule.value);
  if (rule.operator === 'gt' || rule.operator === 'gte') return { low: value, high: null };
  if (rule.operator === 'lt' || rule.operator === 'lte') return { low: null, high: value };
  return { low: value, high: value };
}

/** A change since the last scan: a rule against zero is a direction, any other says its figures. */
function changeRow(name: string, rule: StrategyRule): { name: string; value: string } {
  const { low, high } = boundsOf(rule);
  if (low !== null && high !== null) return { name: `${name} change between`, value: `${low} and ${high}` };
  if (low === 0) return { name, value: 'Rising' };
  if (high === 0) return { name, value: 'Falling' };
  return low !== null ? { name, value: `Up more than ${low}` } : { name, value: `Up no more than ${high}` };
}

/** Where the price sits against an average, in percent of it. */
function averageRow(average: string, rule: StrategyRule): { name: string; value: string } {
  const { low, high } = boundsOf(rule);
  if (low !== null && high !== null) {
    return { name: 'Price', value: low === -high ? `Within ${high}% of its ${average}` : `Between ${low}% and ${high}% from its ${average}` };
  }
  const side = (figure: number) => (figure < 0 ? 'below' : 'above');
  if (low !== null) return { name: 'Price', value: `More than ${Math.abs(low)}% ${side(low)} its ${average}` };
  const figure = high ?? 0;
  return { name: 'Price', value: `${figure < 0 ? 'More' : 'Less'} than ${Math.abs(figure)}% ${side(figure)} its ${average}` };
}

/**
 * One rule as a row: what it checks, then what it needs. Written from the rule's own figures, so the
 * words cannot drift from what is matched.
 */
export function ruleRow(rule: StrategyRule): { name: string; value: string } {
  const { low, high } = boundsOf(rule);
  const average = AVERAGE[rule.field];
  if (average) return averageRow(average, rule);
  switch (rule.field) {
    case 'rsi':
      if (low !== null && high !== null) return { name: 'RSI between', value: `${low} and ${high}` };
      return low !== null ? { name: 'RSI above', value: `${low}` } : { name: 'RSI below', value: `${high}` };
    case 'rsiDelta':
      return changeRow('RSI', rule);
    case 'histDelta':
      return changeRow('MACD histogram', rule);
    case 'distanceFromLow':
      return { name: 'Price', value: `Within ${high}% of its 60-day low` };
    case 'volumeRatio':
      return { name: 'Volume', value: low !== null ? `At least ${low}x usual` : `Under ${high}x usual` };
    case 'score':
      return { name: 'Score', value: low !== null ? `${low} or more` : `Under ${high}` };
    case 'status':
      return { name: 'Setup', value: `${rule.operator === 'ne' ? 'Not ' : ''}${statusLabel(rule.value as SignalStatus)}` };
    default:
      return { name: String(rule.field), value: String(rule.value) };
  }
}

/**
 * The RSI range a rule set checks, 0 to 100 on a side its rule leaves open ("RSI below 30" is 0 to 30).
 * null when it has no RSI rule, so there is no range to adjust.
 */
export function rsiRange(strategy: Strategy): [number, number] | null {
  const rule = strategy.rules.find((r) => r.field === 'rsi');
  if (!rule) return null;
  const { low, high } = boundsOf(rule);
  return [low ?? 0, high ?? 100];
}

/** The rule set with its RSI range changed. Its own range gives back the rule set as written. */
export function withRsiRange(strategy: Strategy, [low, high]: [number, number]): Strategy {
  const own = rsiRange(strategy);
  if (!own || (own[0] === low && own[1] === high)) return strategy;
  return {
    ...strategy,
    rules: strategy.rules.map((rule) => (rule.field === 'rsi' ? { ...rule, operator: 'between' as const, value: [low, high] } : rule)),
  };
}
