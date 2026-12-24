import { storySession } from '@/lib/market-story/load';
import { closeOn, exchangeOf, US_MARKET_CALENDAR_END, US_MARKET_CALENDAR_START, nyParts } from '@/lib/market-calendar';
import { readScanCoverage } from '@/lib/scan-coverage';
import { scanFreshness } from '@/lib/scan-freshness';

const HOUR = 3_600_000;
// The database's clock and the app's are not the same clock. A finish time this far ahead is a
// finished run, not a record from the future.
const CLOCK_SKEW = 5 * 60_000;

type State = 'current' | 'delayed' | 'stale' | 'missing' | 'partial' | 'failed' | 'invalid' | 'sample';
type Run = {
  status: string;
  timeframe: string;
  started_at: string;
  finished_at: string | null;
  tickers_scanned: number | null;
  signals_created: number | null;
  payload?: Record<string, unknown> | null;
};
type Listing = {
  symbol: string;
  country: string | null;
  scan_timeframe: string | null;
  stock_signals: { candle_time: string; signal_score: number | null }[];
};

export type ScanHealth = {
  status: State;
  scope: 'US_1h';
  checkedAt: string;
  completedAt: string | null;
  expectedBarAt: string | null;
  // The common bar and counts are reported only after matching every saved score.
  barAt: string | null;
  /** Previous hour still present for the full roster, without implying the refresh worked. */
  savedBarAt?: string;
  verifiedScores: number | null;
  enabled: number | null;
  /** Names the run priced but could not score yet: too little history. Covered, not missed. */
  tooNew?: number;
};

// The worker reads an empty country as US and an empty timeframe as hourly (supabase_repo.py,
// DEFAULT_TIMEFRAME), and scans the name. Read them the same way, or one such row would turn
// a complete scan into an unverified one for good. A value that is set and wrong still fails.
const usHourly = (row: Listing): boolean =>
  (row.country || 'US') === 'US' && (row.scan_timeframe || '1h') === '1h' && exchangeOf(row.symbol) === 'US';

function timestamp(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)
    && Number.isFinite(Date.parse(value));
}

// Like drop_incomplete_last_candle in the worker, an hourly bar stamped with its
// opening time is eligible one hour later. The last bar starts 30 min before
// the cash close, including short sessions. Overnight jobs can reuse that bar.
export function expectedScanBar(now: number): number | null {
  const cutoff = now - HOUR;
  if (!Number.isFinite(cutoff) || nyParts(new Date(cutoff)).date > US_MARKET_CALENDAR_END) return null;
  const session = storySession(new Date(cutoff));
  if (session.date < US_MARKET_CALENDAR_START || session.date > US_MARKET_CALENDAR_END) return null;
  return session.closed
    ? closeOn(session.date).getTime() - HOUR / 2
    : Math.floor((cutoff - HOUR / 2) / HOUR) * HOUR + HOUR / 2;
}

/** When the last run that was not skipped finished: read from the run alone, whatever else failed. */
export function runFinishedAt(run: Run | null, now: number): string | null {
  return run && timestamp(run.finished_at) && Date.parse(run.finished_at) <= now + CLOCK_SKEW ? run.finished_at : null;
}

export function emptyScan(status: State, now: number): ScanHealth {
  return {
    status, scope: 'US_1h', checkedAt: new Date(now).toISOString(),
    completedAt: null, barAt: null, expectedBarAt: null, enabled: null, verifiedScores: null,
  };
}

function names(input: unknown): string[] | null {
  if (!Array.isArray(input) || !input.every((v) => typeof v === 'string' && v.trim())) return null;
  return input.map((v: string) => v.trim().toUpperCase());
}

// A partial write can leave different latest bars. Look for an actual shared
// timestamp among the two retained readings for each name. Do not infer one
// from the oldest timestamp or expose a single company in the health response.
function commonSavedHour(rows: Listing[], count: number | null, now: number): string | null {
  const roster = names(rows.map(row => row.symbol));
  if (!roster?.length || count !== rows.length || new Set(roster).size !== count) return null;
  let candidates: number[] | null = null;
  for (const row of rows) {
    if (!row.symbol || !usHourly(row) || !Array.isArray(row.stock_signals)) return null;
    const stamps = row.stock_signals.filter((bar) => timestamp(bar.candle_time) &&
      bar.signal_score != null && Number.isFinite(bar.signal_score) && bar.signal_score >= 0 && bar.signal_score <= 100)
      .map((bar) => Date.parse(bar.candle_time));
    if (!stamps.length || stamps.length !== row.stock_signals.length ||
        stamps.some((at, i) => at + HOUR > now || (i > 0 && stamps[i - 1]! <= at))) return null;
    candidates = candidates === null ? stamps : candidates.filter((stamp: number) => stamps.includes(stamp));
    if (!candidates.length) return null;
  }
  const match = candidates?.find((at) => expectedScanBar(at + HOUR) === at);
  return match === undefined ? null : new Date(match).toISOString();
}

/**
 * A recent job timestamp alone cannot vouch for the public US scanner. Reconcile
 * the worker's same-run roster with the enabled list and the latest saved hourly
 * score for each name. Neither private overlays nor Australian quotes or annual
 * results are part of this check. Never publish payloads, symbols or DB errors.
 */
export function assessScan(run: Run | null, rows: Listing[], count: number | null, now: number): ScanHealth {
  const result = emptyScan('missing', now);
  const fail = (status: State): ScanHealth => {
    const savedBarAt = status === 'partial' || status === 'failed' ? commonSavedHour(rows, count, now) : null;
    return { ...result, status, ...(savedBarAt ? { savedBarAt } : {}) };
  };
  if (!run) return result;
  result.completedAt = runFinishedAt(run, now);
  if (run.status === 'failed') return fail('failed');
  if (run.status !== 'success' || run.timeframe !== '1h' || !result.completedAt ||
      !timestamp(run.started_at) || Date.parse(run.started_at) > Date.parse(result.completedAt)) return fail('invalid');

  const coverage = readScanCoverage(run.status, run.payload);
  if (!coverage || !coverage.listed || !rows.length || count === null) return result;
  if (count !== rows.length) return fail('partial'); // PostgREST row limit or truncated response
  const roster = names(rows.map((r) => r.symbol));
  if (!roster || new Set(roster).size !== count) return fail('invalid');
  if (rows.some((r) => !usHourly(r))) return fail('invalid');
  result.enabled = count;

  const scored = names(run.payload?.symbols_scanned);
  const priceOnly = names((run.payload?.scan_coverage as Record<string, unknown>).price_only_symbols);
  const omitted = names(run.payload?.symbols_not_scored);
  const failed = names(run.payload?.symbols_failed);
  if (!scored || !priceOnly || !omitted || !failed) return result;
  const recorded = new Set([...scored, ...priceOnly]);
  if (recorded.size !== scored.length + priceOnly.length ||
      scored.length !== coverage.scored || priceOnly.length !== coverage.priceOnly ||
      run.tickers_scanned !== scored.length || run.signals_created !== scored.length) return fail('invalid');
  if (!scored.length) return result;
  // A name the run priced but is too new to score is covered: it will be scored once it has
  // history. Only a name the run failed to read, or held back, makes the scan partial.
  if (failed.length || omitted.length || coverage.listed !== count ||
      roster.some((name) => !recorded.has(name))) return fail('partial');
  const tooNew = new Set(priceOnly);

  const expected = expectedScanBar(now);
  if (expected === null) return fail('invalid');
  result.expectedBarAt = new Date(expected).toISOString();
  const bars = new Set<number>();
  let unscored = false;
  for (const row of rows) {
    if (!Array.isArray(row.stock_signals)) return fail('invalid');
    if (tooNew.has(row.symbol.trim().toUpperCase())) continue;
    const [latest, previous] = row.stock_signals;
    if (!latest || latest.signal_score == null) { unscored = true; continue; }
    if (!Number.isFinite(latest.signal_score) || latest.signal_score < 0 || latest.signal_score > 100 ||
        !timestamp(latest.candle_time)) return fail('invalid');
    const at = Date.parse(latest.candle_time);
    if (at + HOUR > Date.parse(result.completedAt) || at > expected ||
        (previous && (!timestamp(previous.candle_time) || Date.parse(previous.candle_time) >= at))) return fail('invalid');
    bars.add(at);
  }
  if (!bars.size) return result;
  if (bars.size !== 1 || unscored) return fail('partial');

  const [at] = bars;
  if (expectedScanBar(at + HOUR) !== at) return fail('invalid');
  const { stale, hoursAgo } = scanFreshness(result.completedAt, Math.max(now, Date.parse(result.completedAt)));
  // Allow a single cadence for the worker to catch up after a new bar matures.
  const behind = at !== expected;
  const status = stale || (behind && at !== expectedScanBar(now - HOUR))
    ? 'stale' : behind || hoursAgo > 1 ? 'delayed' : 'current';
  return {
    ...result, status, barAt: new Date(at).toISOString(), verifiedScores: scored.length,
    ...(tooNew.size ? { tooNew: tooNew.size } : {}),
  };
}
