/**
 * Every scanned name in one list, for the charts that show the whole scan at once: its price, the day's move and its
 * three-month move.
 *
 * The price and the day's move are the signal rows' own, so a dot never disagrees with the same name's row elsewhere.
 * The older price is one stored read for the whole list, from Lyra's own prices, kept an hour for everyone. No market
 * call. A figure that is not known is null and never 0.
 *
 * What the price is for each $1 of profit, and what the company is worth, come from the companies' own SEC filings, as
 * the nightly job last read them (src/lib/sec/company-value.ts). A figure that is not known is null with its reason, and
 * a very large one is given as it is: a chart that cannot fit it is to say so, not drop it.
 */
import { cacheGet, cacheSet } from '@/lib/cache';
import { dayMove } from '@/lib/day-move';
import { figuresAt, readCompanyValues, type CompanyFigures, type CompanyValueRow } from '@/lib/sec/company-value';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { SignalRow } from '@/types/scanner';

const CACHE_KEY = 'scan-list:v1';
const KEEP_SECONDS = 3_600;
const DAY_MS = 86_400_000;
/** The scan's stored bars are hourly. */
const TIMEFRAME = '1h';
/** The older price may sit this far before its day, for a long weekend. Further back is not a three-month move. */
const OLDER_PRICE_DAYS = 7;
/** Stored prices and the row's price further apart than this mean a share split between the two reads. */
const SAME_PRICE = 1.5;

export interface ScanListRow extends CompanyFigures {
  symbol: string;
  companyName: string;
  price: number;
  /** Percent, the same figure the name's row shows. */
  dayMove: number | null;
  /** Percent since the last stored price at or before the same day three months ago. */
  threeMonthMove: number | null;
  /** What a company with no profit lost a share over its last 12 months, in US dollars. Only for one that lost. */
  lostPerShare?: number;
}

export interface ScanList {
  rows: ScanListRow[];
  /** The day the three-month moves are measured from, YYYY-MM-DD in New York. */
  since: string;
}

interface Stored {
  since: string;
  prices: Record<string, { newest: number; older: number | null }>;
}

type Row = Record<string, unknown>;
/** A numeric column can arrive as a number or as text. */
const positive = (value: unknown): number | null => {
  const n = value === null || value === undefined ? NaN : Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const first = (value: unknown): Row | undefined => (Array.isArray(value) ? (value[0] as Row | undefined) : undefined);

const newYorkDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });

/** The same date three months back, or that month's last day when it has no such date (31 May gives 28 February). */
export function threeMonthsBefore(now: Date): string {
  const [year, month, day] = newYorkDay.format(now).split('-').map(Number) as [number, number, number];
  const lastOfMonth = new Date(Date.UTC(year, month - 3, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 4, Math.min(day, lastOfMonth))).toISOString().slice(0, 10);
}

type Db = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

async function readStored(db: Db, now: Date): Promise<Stored | null> {
  const since = threeMonthsBefore(now);
  // 22:00 UTC: after New York's close on that day and before Sydney's next open, in summer time and out of it.
  const dayEnd = Date.parse(`${since}T22:00:00Z`);
  // Two index probes a name in one request: its newest stored bar, and its last bar by the end of that day.
  const names = await db
    .from('stock_tickers')
    .select('symbol,newest:stock_candles(close),older:stock_candles(close)')
    .eq('is_active', true)
    .eq('newest.timeframe', TIMEFRAME)
    .eq('older.timeframe', TIMEFRAME)
    .lte('older.candle_time', new Date(dayEnd).toISOString())
    .gte('older.candle_time', new Date(dayEnd - OLDER_PRICE_DAYS * DAY_MS).toISOString())
    .order('candle_time', { referencedTable: 'newest', ascending: false })
    .limit(1, { referencedTable: 'newest' })
    .order('candle_time', { referencedTable: 'older', ascending: false })
    .limit(1, { referencedTable: 'older' })
    .limit(1000);
  if (names.error) return null;

  const prices: Stored['prices'] = {};
  for (const row of names.data as unknown as Row[]) {
    const newest = positive(first(row.newest)?.close);
    if (newest !== null) prices[String(row.symbol)] = { newest, older: positive(first(row.older)?.close) };
  }
  // Nothing stored, or nothing this reader may see: not an answer to keep for everyone.
  return Object.keys(prices).length ? { since, prices } : null;
}

function rowFor(signal: SignalRow, stored: Stored, filed: CompanyValueRow | undefined, now: Date): ScanListRow {
  const price = stored.prices[signal.symbol];
  const apart = price ? signal.close / price.newest : NaN;
  const sameShares = apart < SAME_PRICE && apart > 1 / SAME_PRICE;
  const figures = figuresAt(signal.close, filed, now.getTime());
  const shares = Number(filed?.diluted_shares ?? 0);
  return {
    symbol: signal.symbol,
    companyName: signal.companyName,
    price: signal.close,
    dayMove: dayMove(signal.symbol, { signal })?.pct ?? null,
    threeMonthMove: price?.older && sameShares ? (signal.close / price.older - 1) * 100 : null,
    ...(figures.pricePerDollarOfProfit.reason === 'loss' && shares > 0 ? { lostPerShare: -Number(filed!.profit_usd) / shares } : {}),
    ...figures,
  };
}

/**
 * The whole scan, in the order of the signal rows given (the ones the page already holds). A sample row and a row with
 * no price are left out. Null when the stored read failed, so a screen can say so and never draw an empty chart.
 */
export async function readScanList(signals: readonly SignalRow[], now = new Date()): Promise<ScanList | null> {
  try {
    const key = `${CACHE_KEY}:${threeMonthsBefore(now)}`;
    let stored = await cacheGet<Stored>(key);
    if (!stored) {
      const db = await createSupabaseServerClient();
      stored = db ? await readStored(db, now) : null;
      if (!stored) return null;
      await cacheSet(key, stored, KEEP_SECONDS);
    }
    const kept = stored;
    const shown = signals.filter((signal) => !signal.sample && signal.close > 0);
    const filed = await readCompanyValues();
    return { since: kept.since, rows: shown.map((signal) => rowFor(signal, kept, filed[signal.symbol], now)) };
  } catch {
    return null;
  }
}
