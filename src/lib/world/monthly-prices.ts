/**
 * Prices for the four materials with no future Lyra can read: lithium, uranium, nickel and rare earths.
 * Each is the month's average the International Monetary Fund publishes in its Primary Commodity Prices,
 * a free, open dataset whose terms ask that it is named and linked wherever it is shown. A month's average
 * is not a close, so it is its own shape and never sits among the recorded closes.
 *
 * One request reads all four. A read is kept: used as it is for six hours, and after that only for what the IMF
 * does not answer or leaves out, which is still true because every figure carries its month. With no kept copy the
 * read is 'failed' and the page says so. No database gives 'none', as commodity-prices.ts does.
 */
import { cacheGet, cacheSet } from '@/lib/cache';
import { MONTHLY_SERIES } from '@/lib/commodities';
import { periodsApart } from '@/lib/economy/period';
import { env } from '@/lib/env';

export interface MonthlyPrice {
  /** The month's average, in US dollars. */
  price: number;
  /** The change from the month before, in percent. Null when that month is not there: never a made-up 0. */
  monthPct: number | null;
  /** The month averaged, "2026-11". */
  month: string;
  /** What one price buys: "tonne", "pound". */
  per: string;
  /** The product priced, where it is one form of the material and not the whole of it. */
  product?: string;
}

export type MonthlyPrices =
  | { status: 'none' }
  | { status: 'failed' }
  /** Keyed by the material's name in content/commodities.jsonl. */
  | { status: 'ok'; prices: Record<string, MonthlyPrice> };

const DATA_URL = `https://api.imf.org/external/sdmx/2.1/data/IMF.RES,PCPS/G001.${Object.values(MONTHLY_SERIES)
  .map((series) => series.code)
  .join('+')}.USD.M?lastNObservations=3`;
const CACHE_KEY = 'commodities:imf-monthly:v1';
const FRESH_MS = 6 * 60 * 60 * 1000;
const KEPT_SECONDS = 120 * 24 * 60 * 60;
const TIMEOUT_MS = 6_000;
/** After a failed read the IMF is not asked again for this long, so an outage does not hold up every page. */
const FAILURE_MEMORY_MS = 5 * 60 * 1000;
let failedUntil = 0;

/** Tests only: a failure in one case must not answer for the next. */
export function resetMonthlyPricesForTests(): void {
  failedUntil = 0;
}
/** A month is published about six weeks after it starts; one older than this is a series that has stopped. */
const MAX_MONTHS_OLD = 4;

const COLUMNS = ['COUNTRY', 'INDICATOR', 'DATA_TRANSFORMATION', 'FREQUENCY', 'TIME_PERIOD', 'OBS_VALUE', 'SCALE'] as const;

interface MonthRow {
  code: string;
  /** "2026-11" */
  month: string;
  price: number;
}

/**
 * The averages in one reply. Columns are found by name, never by place, and a row in any other currency, frequency
 * or scale is not read. The columns read come before any quoted text, so a plain split of the line finds them.
 */
export function parseMonthRows(csv: string): MonthRow[] {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/);
  const header = lines[0]!.split(',');
  const at = COLUMNS.map((name) => header.indexOf(name));
  if (at.includes(-1)) return [];
  return lines.slice(1).flatMap((line) => {
    const cells = line.split(',');
    const [country, code, currency, frequency, period, value, scale] = at.map((index) => cells[index] ?? '') as [string, string, string, string, string, string, string];
    const month = /^(\d{4})-M(\d{2})$/.exec(period);
    const price = Number(value);
    const usable = country === 'G001' && currency === 'USD' && frequency === 'M' && scale === '0' && month && Number.isFinite(price) && price > 0;
    return usable ? [{ code, month: `${month[1]}-${month[2]}`, price }] : [];
  });
}

/** Every month held, with the new reply's figure where both have one: a material it leaves out keeps its earlier rows. */
function merged(kept: MonthRow[], read: MonthRow[]): MonthRow[] {
  return [...new Map([...kept, ...read].map((row) => [`${row.code} ${row.month}`, row])).values()];
}

function pricesFrom(rows: MonthRow[], nowMs: number): Record<string, MonthlyPrice> {
  const thisMonth = new Date(nowMs).toISOString().slice(0, 7);
  const prices: Record<string, MonthlyPrice> = {};
  for (const [name, { code, per, product }] of Object.entries(MONTHLY_SERIES)) {
    const read = rows.filter((row) => row.code === code).sort((a, b) => a.month.localeCompare(b.month));
    const latest = read[read.length - 1];
    if (!latest || (periodsApart(latest.month, thisMonth) ?? Infinity) > MAX_MONTHS_OLD) continue;
    const before = read[read.length - 2];
    const monthPct = before && periodsApart(before.month, latest.month) === 1 ? (latest.price / before.price - 1) * 100 : null;
    prices[name] = { price: latest.price, monthPct, month: latest.month, per, ...(product ? { product } : {}) };
  }
  return prices;
}

export async function readMonthlyPrices(
  nowMs: number = Date.now(),
  fetchImpl: typeof fetch = fetch,
  url: string | undefined = env.NEXT_PUBLIC_SUPABASE_URL,
  key: string | undefined = env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
): Promise<MonthlyPrices> {
  if (!url || !key) return { status: 'none' };
  const kept = await cacheGet<{ readAt: number; rows: MonthRow[] }>(CACHE_KEY);
  const fallback = (): MonthlyPrices => (kept ? { status: 'ok', prices: pricesFrom(kept.rows, nowMs) } : { status: 'failed' });
  if ((kept && nowMs - kept.readAt < FRESH_MS) || nowMs < failedUntil) return fallback();
  try {
    const res = await fetchImpl(DATA_URL, { headers: { Accept: 'text/csv' }, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`IMF prices HTTP ${res.status}`);
    const read = parseMonthRows(await res.text());
    if (read.length === 0) throw new Error('IMF prices: nothing readable');
    const rows = merged(kept?.rows ?? [], read);
    await cacheSet(CACHE_KEY, { readAt: nowMs, rows }, KEPT_SECONDS);
    return { status: 'ok', prices: pricesFrom(rows, nowMs) };
  } catch {
    failedUntil = nowMs + FAILURE_MEMORY_MS;
    return fallback();
  }
}
