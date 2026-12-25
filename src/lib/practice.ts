/**
 * Practice (learn-practice-v3.html): past setups from Lyra's own scan history, read as they are stored.
 * A past setup is a strong_setup signal from signal_outcomes with its measured returns, and the stored
 * closes around it from stock_candles. Nothing here is made up. "What would you do?" is never graded, and
 * its cases are picked by a fixed, blind rule (the newest complete case per name, shown in date order),
 * never by what happened next, so losses show as often as they happened. Reads only; no model call.
 *
 * "Spot the pattern" has a right answer, so the answer must be something the chart itself shows. The engine
 * has a reading only for "fallen and starting to turn" (its strong setup). The other two are facts of the
 * stored closes: a chart that ends at its highest close is breaking out, and one that ends at its lowest is
 * still falling. A strong setup whose picture could be read as either is left out, and with fewer than two
 * different right answers nothing is asked: a question that always has the same answer teaches nothing.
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
  /** The stored closes up to the signal, oldest first, and the first and last of their times: all a reader may see before choosing. */
  before: { closes: number[]; from: string; to: string };
  /** The measured move after the signal, in percent. Null where none was measured. */
  returns: { d1: number | null; d5: number | null; d20: number };
  /** Percent from the signal's close, one a stored close, ending on the measured 20-day move. Null when the stored closes do not reach it. */
  after: { points: number[]; to: string } | null;
  /** Where the stored closes came from, as each row keeps it. Absent when a row does not say. */
  feed?: string;
}

export type Pattern = 'turning' | 'breaking' | 'falling';

/** One past chart to read, with the answer it shows. */
export interface PatternChart {
  symbol: string;
  company: string | null;
  /** The stored closes, oldest first, and the first and last of their times. */
  closes: number[];
  from: string;
  to: string;
  pattern: Pattern;
  /** Where the stored closes came from, as each row keeps it. Absent when a row does not say. */
  feed?: string;
}

/** `charts` is empty when the stored closes give no fair question. */
export type PracticeRead = { state: 'ready'; setups: PastSetup[]; charts: PatternChart[] } | { state: 'none' } | { state: 'no-history' } | { state: 'unread' };

/** The timeframe the scanner stores and signals on (workers config DEFAULT_TIMEFRAME). */
export const PRACTICE_TIMEFRAME = '1h';
/** How many closes before a signal a chart shows, and the fewest worth drawing. */
const BARS = 60;
const MIN_BARS = 12;
/** How far back a name's closes are read, to find a stretch that ended at its highest or lowest close. */
const LOOK_BACK = 180;
/** The stored closes read after a signal: 20 trading days is about 140, and a little over for a day with more. */
const LOOK_AHEAD = 160;
/** Where 20 trading days falls among those closes: about the 140th, and sooner on an exchange with a shorter day. */
const AFTER_20_DAYS = { least: 100, usual: 139 };
/** A line ends on the measured 20-day move only where a stored close agrees with it to this many percentage points. */
const AGREES = 0.05;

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

interface Bar {
  time: string;
  close: number;
}
export type StoredCandle = { candle_time: string; close: number | string | null; source?: string | null };

/** The scanner's own names for its price feeds (workers/stock_scanner/market_data.py), in words. */
const FEEDS: Record<string, string> = { yfinance: 'Yahoo Finance', stooq: 'Stooq' };

/** The feed or feeds these closes were stored from. Nothing when any one of them does not say, or names one not known here. */
function feedOf(candles: readonly StoredCandle[]): { feed?: string } {
  const named = [...new Set(candles.map(({ source }) => (source ? FEEDS[source] : undefined)))];
  return named.length > 0 && named.every(Boolean) ? { feed: named.join(' and ') } : {};
}

const barsOf = (candles: readonly StoredCandle[]): Bar[] =>
  candles
    .map((c) => ({ time: c.candle_time, close: num(c.close) }))
    .filter((c): c is Bar => c.close !== null && c.close > 0)
    .sort((a, b) => a.time.localeCompare(b.time));

/**
 * The move after a signal as a line that ends on its measured 20-day figure. The engine picks that close by the
 * exchange's calendar, so it is found here by its figure, never by counting closes: the close that agrees best,
 * and nearness to the usual place only parts two that agree equally. Where no stored close agrees there is no line, so a picture never says something other than the figure beside it.
 */
function moveAfter(entry: number, bars: readonly Bar[], d20: number): PastSetup['after'] {
  const points = bars.map((bar) => ((bar.close - entry) / entry) * 100);
  const gap = (at: number) => Math.abs(points[at]! - d20);
  const away = (at: number) => Math.abs(at - AFTER_20_DAYS.usual);
  let end = -1;
  for (let at = AFTER_20_DAYS.least; at < points.length; at += 1) {
    if (gap(at) > AGREES) continue;
    if (end < 0 || gap(at) < gap(end) || (gap(at) === gap(end) && away(at) < away(end))) end = at;
  }
  return end < 0 ? null : { points: [0, ...points.slice(0, end + 1)], to: bars[end]!.time };
}

/** A past setup from its outcome row and its stored candles (any order), or null when too few closes are stored. */
export function toPastSetup(row: OutcomeRead, candles: readonly StoredCandle[], company: string | null): PastSetup | null {
  const every = barsOf(candles);
  const bars = every.filter((c) => c.time <= row.signal_candle_time);
  if (bars.length < MIN_BARS) return null;
  const d20 = num(row.return_20d)!;
  const shown = bars.slice(-BARS);
  return {
    symbol: row.symbol,
    company,
    signalTime: row.signal_candle_time,
    score: Math.round(num(row.signal_score)!),
    before: { closes: shown.map((bar) => bar.close), from: shown[0]!.time, to: shown[shown.length - 1]!.time },
    returns: { d1: num(row.return_1d), d5: num(row.return_5d), d20 },
    after: moveAfter(bars[bars.length - 1]!.close, every.filter((c) => c.time > row.signal_candle_time), d20),
    ...feedOf(candles),
  };
}

/** What a stretch of closes shows by itself: it ends at its highest close, or at its lowest, or neither. */
export function shapeOf(closes: readonly number[]): 'breaking' | 'falling' | null {
  const last = closes[closes.length - 1];
  if (last === undefined || closes.length < MIN_BARS) return null;
  const before = closes.slice(0, -1);
  if (last > Math.max(...before)) return 'breaking';
  if (last < Math.min(...before)) return 'falling';
  return null;
}

/** The newest full stretch before the signal that ends the way `wanted` does. */
function stretch(bars: readonly Bar[], wanted: 'breaking' | 'falling'): Bar[] | null {
  for (let end = bars.length - 1; end >= BARS; end -= 1) {
    const window = bars.slice(end - BARS, end);
    if (shapeOf(window.map((b) => b.close)) === wanted) return window;
  }
  return null;
}

const TURNS: readonly Pattern[] = ['turning', 'falling', 'breaking'];

/**
 * One chart a name, in ticker order. Which pattern a name is asked for goes by its place in that order, with the
 * next one tried where the name never showed it: nothing here looks at what the price did afterwards.
 */
export function pickCharts(names: ReadonlyArray<{ row: OutcomeRead; candles: readonly StoredCandle[]; company: string | null }>): PatternChart[] {
  const charts: PatternChart[] = [];
  [...names]
    .sort((a, b) => a.row.symbol.localeCompare(b.row.symbol))
    .forEach(({ row, candles, company }, place) => {
      const bars = barsOf(candles).filter((c) => c.time <= row.signal_candle_time);
      const setup = bars.slice(-BARS);
      const closes = setup.map((b) => b.close);
      const last = closes[closes.length - 1] ?? 0;
      // The setup's picture must show what the answer says: lower than it began, and off its lowest close.
      const turned = closes.length === BARS && shapeOf(closes) === null && last < closes[0]! && last > Math.min(...closes);
      for (let tried = 0; tried < TURNS.length; tried += 1) {
        const pattern = TURNS[(place + tried) % TURNS.length]!;
        const found = pattern === 'turning' ? (turned ? setup : null) : stretch(bars, pattern);
        if (!found) continue;
        charts.push({ symbol: row.symbol, company, closes: found.map((b) => b.close), from: found[0]!.time, to: found[found.length - 1]!.time, pattern, ...feedOf(candles) });
        break;
      }
    });
  return new Set(charts.map((chart) => chart.pattern)).size >= 2 ? charts : [];
}

/** The least a client must offer for these reads: Supabase's query builder, as both clients have it. */
type Query = PromiseLike<{ data: unknown; error: unknown }> & {
  eq(column: string, value: unknown): Query;
  in(column: string, values: unknown[]): Query;
  lte(column: string, value: unknown): Query;
  gt(column: string, value: unknown): Query;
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

    const candlesOf = (symbol: string) => db.from('stock_candles').select('candle_time, close, source').eq('symbol', symbol).eq('timeframe', PRACTICE_TIMEFRAME);
    const reads = await Promise.all(
      picked.map(async (row) => {
        const [before, after] = await Promise.all([
          candlesOf(row.symbol).lte('candle_time', row.signal_candle_time).order('candle_time', { ascending: false }).limit(LOOK_BACK),
          candlesOf(row.symbol).gt('candle_time', row.signal_candle_time).order('candle_time', { ascending: true }).limit(LOOK_AHEAD),
        ]);
        const candles = [...((before.data as StoredCandle[] | null) ?? []), ...((after.data as StoredCandle[] | null) ?? [])];
        return { row, candles, company: company.get(row.symbol) ?? null, failed: Boolean(before.error || after.error) };
      }),
    );
    if (reads.some((read) => read.failed)) return { state: 'unread' };
    const setups = reads
      .map((read) => toPastSetup(read.row, read.candles, read.company))
      .filter((setup): setup is PastSetup => setup !== null)
      .slice(0, count);
    return setups.length ? { state: 'ready', setups, charts: pickCharts(reads) } : { state: 'none' };
  } catch {
    return { state: 'unread' };
  }
}
