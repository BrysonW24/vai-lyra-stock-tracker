/**
 * Track Record - the HONEST, measured performance of Lyra's live signals, aggregated from
 * real signal_outcomes rows (not the illustrative preset numbers in strategy.ts).
 *
 * The deterministic engine owns every number here; this module only aggregates rows the
 * outcome-labelling worker already wrote. No estimation, no smoothing, no rounding that
 * changes a value. If there are no rows, the record is empty and the UI says "not yet
 * measured" - it never falls back to a decorative win rate.
 *
 * Why this exists: strategy.ts shipped hardcoded win rates (67%, 72%) with a comment
 * claiming they came from simulation. They did not, and the real numbers are humbler and
 * occasionally worse than a coin toss - which is exactly why showing the truth matters for
 * a research-only product. Manufactured confidence is the harm; measured honesty is the fix.
 */

import { formatPercent, formatSignedPercent, roundsToNothing } from '@/lib/format';

/** One labelled outcome row as stored in signal_outcomes (only the fields we aggregate). */
export interface OutcomeRow {
  signal_type: string;
  signal_status: string;
  return_1d: number | null;
  return_5d: number | null;
  return_20d: number | null;
  return_60d: number | null;
  /** When the signal fired. Optional so older callers still aggregate. */
  signal_candle_time?: string | null;
}

export type Horizon = '1d' | '5d' | '20d' | '60d';

export const HORIZONS: Horizon[] = ['1d', '5d', '20d', '60d'];

/**
 * A move smaller than round-trip friction is not a win. Counting break-evens as wins
 * inflates the rate; the per-symbol outcome route already uses this same 0.3% floor, so
 * the Track Record and the drawer agree on what "win" means.
 */
export const WIN_THRESHOLD_PCT = 0.3;

/**
 * A win rate on a handful of samples is noise, not a track record. The UI must gate the
 * measured aggregate behind this floor per group and say "still measuring" below it -
 * same threshold the per-symbol route uses.
 */
export const MIN_SAMPLE_FOR_CONFIDENCE = 20;

const RETURN_FIELD: Record<Horizon, keyof OutcomeRow> = {
  '1d': 'return_1d',
  '5d': 'return_5d',
  '20d': 'return_20d',
  '60d': 'return_60d',
};

/** Measured stats for one horizon. n is the count of rows that actually carry that horizon. */
export interface HorizonStat {
  horizon: Horizon;
  n: number;
  /** Percent of measured returns strictly greater than 0. Null when n === 0. */
  winRatePct: number | null;
  /** Mean measured return in percent. Null when n === 0. */
  avgReturnPct: number | null;
  /** Median measured return in percent. Null when n === 0. */
  medianReturnPct: number | null;
  /** Best and worst measured return in percent. Null when n === 0. */
  bestPct: number | null;
  worstPct: number | null;
}

/**
 * How many of a period's measured setups rose above costs: the count the rate is made of. A handful is said as this
 * count ("4 of 6"), never as a rate, which two results would turn into 100%. Null with nothing measured.
 */
export function roseCount(stat: Pick<HorizonStat, 'n' | 'winRatePct'>): number | null {
  return stat.n > 0 && stat.winRatePct !== null ? Math.round((stat.n * stat.winRatePct) / 100) : null;
}

/** One signal-status group (e.g. strong_setup) with its per-horizon measured stats. */
export interface TrackRecordGroup {
  signalStatus: string;
  /** Total rows in this group (rows may still have a null at some horizons). */
  totalRows: number;
  /** Date (YYYY-MM-DD) of the newest signal in this group; null when the rows carry no date. */
  newest: string | null;
  /**
   * Date (YYYY-MM-DD) of the oldest signal in this group; null when the rows carry no date. Left out of
   * replies cached under track-record:v1 before it existed: read it as missing, never as no history.
   */
  oldest?: string | null;
  horizons: HorizonStat[];
}

export interface TrackRecord {
  provenance: 'measured' | 'empty';
  totalOutcomes: number;
  /** Distinct signal types represented, so the UI never implies more coverage than exists. */
  signalTypes: string[];
  groups: TrackRecordGroup[];
}

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function horizonStat(rows: OutcomeRow[], horizon: Horizon): HorizonStat {
  const field = RETURN_FIELD[horizon];
  const values = rows
    .map((r) => r[field])
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  if (values.length === 0) {
    return { horizon, n: 0, winRatePct: null, avgReturnPct: null, medianReturnPct: null, bestPct: null, worstPct: null };
  }

  const wins = values.filter((v) => v > WIN_THRESHOLD_PCT).length;
  const sum = values.reduce((a, v) => a + v, 0);
  const sorted = [...values].sort((a, b) => a - b);

  return {
    horizon,
    n: values.length,
    winRatePct: (100 * wins) / values.length,
    avgReturnPct: sum / values.length,
    medianReturnPct: median(sorted),
    bestPct: sorted[sorted.length - 1],
    worstPct: sorted[0],
  };
}

/** The newest signal date (YYYY-MM-DD) among the rows, read from the data. */
export function newestSignalDate(rows: Array<{ signal_candle_time?: string | null }>): string | null {
  let newest: string | null = null;
  for (const { signal_candle_time: time } of rows) {
    const day = time?.slice(0, 10);
    if (day && (!newest || day > newest)) newest = day;
  }
  return newest;
}

/** The oldest signal date (YYYY-MM-DD) among the rows, read from the data. */
export function oldestSignalDate(rows: Array<{ signal_candle_time?: string | null }>): string | null {
  let oldest: string | null = null;
  for (const { signal_candle_time: time } of rows) {
    const day = time?.slice(0, 10);
    if (day && (!oldest || day < oldest)) oldest = day;
  }
  return oldest;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Whole UTC calendar days between a YYYY-MM-DD date and now. */
export function daysSince(day: string, now: Date = new Date()): number {
  const then = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(then)) return 0;
  return Math.max(0, Math.floor((now.getTime() - then) / 86_400_000));
}

/** "3 Jun 2026" - a YYYY-MM-DD day in words, as the record's dates are shown. */
export function dayWords(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return `${date} ${MONTHS[month - 1]} ${year}`;
}

/** "31 Jul 2026, 129 days ago" - how old a record is, in plain words. */
export function dateWithAge(day: string, now: Date = new Date()): string {
  const age = daysSince(day, now);
  const ago = age === 0 ? 'today' : age === 1 ? 'yesterday' : `${age} days ago`;
  return `${dayWords(day)}, ${ago}`;
}

/**
 * Aggregate raw outcome rows into a measured Track Record. Pure and total: any input
 * (including []) returns a well-formed record. Groups are ordered by totalRows desc so the
 * most-sampled status leads, and ties break alphabetically for deterministic output.
 */
export function aggregateTrackRecord(rows: OutcomeRow[]): TrackRecord {
  if (rows.length === 0) {
    return { provenance: 'empty', totalOutcomes: 0, signalTypes: [], groups: [] };
  }

  const byStatus = new Map<string, OutcomeRow[]>();
  for (const row of rows) {
    const list = byStatus.get(row.signal_status) ?? [];
    list.push(row);
    byStatus.set(row.signal_status, list);
  }

  const groups: TrackRecordGroup[] = [...byStatus.entries()]
    .map(([signalStatus, groupRows]) => ({
      signalStatus,
      totalRows: groupRows.length,
      newest: newestSignalDate(groupRows),
      oldest: oldestSignalDate(groupRows),
      horizons: HORIZONS.map((h) => horizonStat(groupRows, h)),
    }))
    .sort((a, b) => b.totalRows - a.totalRows || a.signalStatus.localeCompare(b.signalStatus));

  const signalTypes = [...new Set(rows.map((r) => r.signal_type))].sort();

  return { provenance: 'measured', totalOutcomes: rows.length, signalTypes, groups };
}

/** A measured percent, signed, through the shared formatter. One that rounds to nothing is "0.0%", on neither side. */
export function formatPct(value: number | null, digits = 1): string {
  if (value === null) return 'n/a';
  return roundsToNothing(value, digits) ? formatPercent(0, digits) : formatSignedPercent(value, digits);
}
