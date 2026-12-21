/**
 * "Every signal and what happened" on /track-record: the per-signal list behind the totals.
 *
 * Rules, all stated in the reply so the page can say them:
 * - One signal per name PER BAND per exchange trading day: the FIRST of that day in that band (earliest candle
 *   time), because later ones in the same band are the same setup seen again and would count it twice. A name that
 *   turns strong later the same day has its own row, and filtering by band in the database gives the same rows as
 *   filtering afterwards. The day is read in the exchange's own zone (New York for US names, Sydney for .AX).
 * - Newest first (signal candle time, then id), read through a cursor.
 * - A win is a return strictly above WIN_THRESHOLD_PCT, the same rule as the totals. A horizon that has not
 *   resolved yet is "not yet", never a zero.
 */
import { exchangeOf } from '@/lib/market-calendar';
import { HORIZONS, WIN_THRESHOLD_PCT, type Horizon } from '@/lib/track-record';

export interface SignalOutcomeDbRow {
  id: string;
  symbol: string;
  signal_candle_time: string;
  signal_status: string;
  signal_score: number | null;
  return_1d: number | null;
  return_5d: number | null;
  return_20d: number | null;
  return_60d: number | null;
  entry_price?: number | null;
}

export interface SignalPeriod {
  horizon: Horizon;
  /** Percent; null while the horizon has not resolved ("not yet"). */
  returnPct: number | null;
  /** True above the 0.3% floor, false at or below it, null while "not yet". */
  win: boolean | null;
}

export interface SignalListRow {
  id: string;
  symbol: string;
  /** The signal's candle time, as stored (UTC). */
  time: string;
  /** The same instant in the exchange's own zone: "Thu 10 Dec 15:00 New York". */
  timeLocal: string;
  band: string;
  score: number | null;
  /** Null for rows labelled before the entry price was kept. */
  entryPrice: number | null;
  periods: SignalPeriod[];
}

export const SIGNAL_LIST_RULE = [
  'One signal per name per band per exchange trading day (the first of the day), newest first.',
  'A win is a return above 0.3%.',
  'Horizons that have not resolved yet read "not yet".',
].join(' ');

const RETURN_FIELD: Record<Horizon, 'return_1d' | 'return_5d' | 'return_20d' | 'return_60d'> = {
  '1d': 'return_1d', '5d': 'return_5d', '20d': 'return_20d', '60d': 'return_60d',
};

const zoneOf = (symbol: string) => (exchangeOf(symbol) === 'ASX' ? 'Australia/Sydney' : 'America/New_York');
// One formatter per zone: building one for each of tens of thousands of rows is what makes a rebuild slow.
const DAY_IN = {
  'Australia/Sydney': new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }),
  'America/New_York': new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }),
} as const;
const placeOf = (symbol: string) => (exchangeOf(symbol) === 'ASX' ? 'Sydney' : 'New York');

/** The signal's instant in its exchange's zone, in words. */
export function exchangeTime(iso: string, symbol: string): string {
  const at = new Date(iso);
  if (!Number.isFinite(at.getTime())) return iso;
  const text = new Intl.DateTimeFormat('en-AU', { timeZone: zoneOf(symbol), weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(at).replaceAll(',', '');
  return `${text} ${placeOf(symbol)}`;
}

const newestFirst = (a: SignalOutcomeDbRow, b: SignalOutcomeDbRow) =>
  b.signal_candle_time.localeCompare(a.signal_candle_time) || a.id.localeCompare(b.id);

/** Keep the first signal per name per band per exchange trading day, newest first. */
export function firstPerNameDay(rows: readonly SignalOutcomeDbRow[]): SignalOutcomeDbRow[] {
  const first = new Map<string, SignalOutcomeDbRow>();
  for (const row of rows) {
    const at = new Date(row.signal_candle_time);
    if (!Number.isFinite(at.getTime())) continue;
    const key = `${row.symbol}|${row.signal_status}|${DAY_IN[zoneOf(row.symbol)].format(at)}`;
    const kept = first.get(key);
    if (!kept || row.signal_candle_time < kept.signal_candle_time || (row.signal_candle_time === kept.signal_candle_time && row.id < kept.id)) first.set(key, row);
  }
  return [...first.values()].sort(newestFirst);
}

export function toListRow(row: SignalOutcomeDbRow): SignalListRow {
  return {
    id: row.id,
    symbol: row.symbol,
    time: row.signal_candle_time,
    timeLocal: exchangeTime(row.signal_candle_time, row.symbol),
    band: row.signal_status,
    score: typeof row.signal_score === 'number' ? row.signal_score : null,
    entryPrice: typeof row.entry_price === 'number' ? row.entry_price : null,
    periods: HORIZONS.map((horizon) => {
      const value = row[RETURN_FIELD[horizon]];
      const measured = typeof value === 'number' && Number.isFinite(value);
      return { horizon, returnPct: measured ? value : null, win: measured ? value > WIN_THRESHOLD_PCT : null };
    }),
  };
}

type Position = Pick<SignalOutcomeDbRow, 'signal_candle_time' | 'id'>;

/** base64url, so it survives a query string as it is: a raw "+" in the time would arrive as a space and skip rows. */
export const encodeCursor = (row: Position): string => Buffer.from(`${row.signal_candle_time}|${row.id}`, 'utf8').toString('base64url');

export function decodeCursor(cursor: string | null): Position | null {
  if (!cursor) return null;
  const text = Buffer.from(cursor, 'base64url').toString('utf8');
  const cut = text.lastIndexOf('|');
  return cut > 0 ? { signal_candle_time: text.slice(0, cut), id: text.slice(cut + 1) } : null;
}

/** True when `row` comes later in the newest-first list than `position`. */
const isAfter = (row: Position, position: Position) =>
  row.signal_candle_time < position.signal_candle_time || (row.signal_candle_time === position.signal_candle_time && row.id > position.id);

/** The rows after the cursor in newest-first order; an unreadable cursor starts from the top. */
export function pageAfter(rows: readonly SignalOutcomeDbRow[], cursor: string | null, limit: number): { page: SignalOutcomeDbRow[]; nextCursor: string | null } {
  const position = decodeCursor(cursor);
  let start = 0;
  if (position) {
    const at = rows.findIndex((row) => isAfter(row, position));
    start = at === -1 ? rows.length : at;
  }
  const page = rows.slice(start, start + limit);
  const more = start + limit < rows.length;
  return { page, nextCursor: more && page.length ? encodeCursor(page[page.length - 1]) : null };
}

/**
 * The kept list is cached in chunks of compact arrays, so one page view pulls the index and one chunk (two at a
 * chunk's edge) however long the record grows: about 130 KB a chunk, never the whole list.
 */
export const CHUNK_ROWS = 1000;

export type CompactRow = [string, string, string, string, number | null, number | null, number | null, number | null, number | null, number | null];

export const toCompact = (r: SignalOutcomeDbRow): CompactRow =>
  [r.id, r.symbol, r.signal_candle_time, r.signal_status, r.signal_score, r.return_1d, r.return_5d, r.return_20d, r.return_60d, r.entry_price ?? null];

export const fromCompact = ([id, symbol, signal_candle_time, signal_status, signal_score, return_1d, return_5d, return_20d, return_60d, entry_price]: CompactRow): SignalOutcomeDbRow =>
  ({ id, symbol, signal_candle_time, signal_status, signal_score, return_1d, return_5d, return_20d, return_60d, entry_price });

export interface ListIndex {
  /** Which build the chunks belong to, so a rebuild never mixes its chunks with an older one's. */
  gen: string;
  total: number;
  /** The first row of each chunk: [time, id]. */
  heads: [string, string][];
}

/** The chunk the page after this cursor starts in. */
export function chunkFor(index: ListIndex, cursor: string | null): number {
  const position = decodeCursor(cursor);
  if (!position) return 0;
  let chunk = 0;
  for (let i = 1; i < index.heads.length; i++) {
    const [signal_candle_time, id] = index.heads[i];
    if (isAfter({ signal_candle_time, id }, position)) break;
    chunk = i;
  }
  return chunk;
}
