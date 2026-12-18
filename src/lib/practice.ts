/**
 * Practice (learn-practice.html): past setups from Lyra's own scan history, read as they are stored.
 * A past setup is a strong_setup signal from signal_outcomes with its measured returns, and the stored
 * closes before it from stock_candles. Nothing here is made up and nothing is scored: "Study a past
 * setup" shows the engine's own reading, and "What would you do?" is never graded. Cases are picked by a
 * fixed, blind rule (the newest complete case per name, shown in date order), never by what happened
 * next, so losses show as often as they happened. Reads only; no model call.
 */

/** One stored outcome row, as read for Practice. */
export interface OutcomeRead {
  symbol: string;
  signal_candle_time: string;
  signal_score: number | string;
  return_1d: number | string | null;
  return_5d: number | string | null;
  return_20d: number | string | null;
}

/** One past setup, ready to show. */
export interface PastSetup {
  symbol: string;
  company: string | null;
  /** When the engine read the setup (the signal's candle time). */
  signalTime: string;
  score: number;
  /** The measured move after the signal, in percent. Null where none was measured. */
  returns: { d1: number | null; d5: number | null; d20: number };
  /** The stored closes before the signal, oldest first, ending at the signal. */
  closes: number[];
  /** The first and last candle times of the closes. */
  from: string;
  to: string;
}

export type PracticeRead = { state: 'ready'; setups: PastSetup[] } | { state: 'none' } | { state: 'no-history' } | { state: 'unread' };

/** The timeframe the scanner stores and signals on (workers config DEFAULT_TIMEFRAME). */
export const PRACTICE_TIMEFRAME = '1h';
/** How many closes before a signal a chart shows, and the fewest worth drawing. */
const BARS = 60;
const MIN_BARS = 12;

const num = (value: number | string | null | undefined): number | null => {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

/** The newest outcome per name, for up to `count` names, newest first; rows with no 20-day result are left out. */
export function pickSetups(rows: readonly OutcomeRead[], count: number): OutcomeRead[] {
  const seen = new Set<string>();
  const picked: OutcomeRead[] = [];
  for (const row of [...rows].sort((a, b) => b.signal_candle_time.localeCompare(a.signal_candle_time))) {
    if (seen.has(row.symbol) || num(row.return_20d) === null || num(row.signal_score) === null) continue;
    seen.add(row.symbol);
    picked.push(row);
    if (picked.length >= count) break;
  }
  return picked;
}

/** A past setup from its outcome row and its stored candles (any order), or null when too few closes are stored. */
export function toPastSetup(row: OutcomeRead, candles: ReadonlyArray<{ candle_time: string; close: number | string | null }>, company: string | null): PastSetup | null {
  const bars = candles
    .map((c) => ({ time: c.candle_time, close: num(c.close) }))
    .filter((c): c is { time: string; close: number } => c.close !== null && c.time <= row.signal_candle_time)
    .sort((a, b) => a.time.localeCompare(b.time))
    .slice(-BARS);
  if (bars.length < MIN_BARS) return null;
  return {
    symbol: row.symbol,
    company,
    signalTime: row.signal_candle_time,
    score: Math.round(num(row.signal_score)!),
    returns: { d1: num(row.return_1d), d5: num(row.return_5d), d20: num(row.return_20d)! },
    closes: bars.map((b) => b.close),
    from: bars[0]!.time,
    to: bars[bars.length - 1]!.time,
  };
}

/** The least a client must offer for these reads: Supabase's query builder, as both clients have it. */
type Query = PromiseLike<{ data: unknown; error: unknown }> & {
  eq(column: string, value: unknown): Query;
  in(column: string, values: unknown[]): Query;
  lte(column: string, value: unknown): Query;
  not(column: string, operator: string, value: unknown): Query;
  order(column: string, options?: { ascending?: boolean }): Query;
  limit(count: number): Query;
};
export interface PracticeDb {
  from(table: string): { select(columns: string): Query };
}

/**
 * Up to `count` past setups, each from a different name. "no-history" when this deploy has no scan
 * history to read (Solo or demo), "none" when it has none that can be drawn, "unread" when a read fails.
 */
export async function loadPastSetups(db: PracticeDb | null, count = 5): Promise<PracticeRead> {
  if (!db) return { state: 'no-history' };
  try {
    const outcomes = await db
      .from('signal_outcomes')
      .select('symbol, signal_candle_time, signal_score, return_1d, return_5d, return_20d')
      .eq('signal_status', 'strong_setup')
      .not('return_20d', 'is', null)
      .order('signal_candle_time', { ascending: false })
      .limit(60);
    if (outcomes.error) return { state: 'unread' };
    const picked = pickSetups((outcomes.data as OutcomeRead[] | null) ?? [], count + 3);
    if (picked.length === 0) return { state: 'none' };

    const names = await db.from('stock_tickers').select('symbol, company_name').in('symbol', picked.map((p) => p.symbol));
    const company = new Map(((names.data as Array<{ symbol: string; company_name: string | null }> | null) ?? []).map((t) => [t.symbol, t.company_name]));

    const setups: PastSetup[] = [];
    for (const row of picked) {
      if (setups.length >= count) break;
      const candles = await db
        .from('stock_candles')
        .select('candle_time, close')
        .eq('symbol', row.symbol)
        .eq('timeframe', PRACTICE_TIMEFRAME)
        .lte('candle_time', row.signal_candle_time)
        .order('candle_time', { ascending: false })
        .limit(BARS);
      if (candles.error) return { state: 'unread' };
      const setup = toPastSetup(row, (candles.data as Array<{ candle_time: string; close: number | string | null }> | null) ?? [], company.get(row.symbol) ?? null);
      if (setup) setups.push(setup);
    }
    return setups.length ? { state: 'ready', setups } : { state: 'none' };
  } catch {
    return { state: 'unread' };
  }
}
