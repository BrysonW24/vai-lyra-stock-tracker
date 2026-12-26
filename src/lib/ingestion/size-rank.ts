/**
 * A company's place by size among the companies Lyra scans in the same industry, for the stock page's "Where it sits".
 *
 * Size is the shares on the company's own SEC report times its latest price (src/lib/sec/company-value.ts), the same
 * figure the heat map uses. The industry is SEC's own code for the company. No other source of size is used.
 *
 * There is no place, and no word of one, when:
 * - a scanned US company's industry has not been read yet: it could belong here, and be larger;
 * - fewer than five other companies in the industry have a size.
 * Two share classes are one company. A company that could be larger and cannot be placed is counted, never passed over in
 * silence: one with no size, one with no recent price (the scan drops those from its signals), and one SEC gives no industry for.
 */
import { FACT_DAYS, MIN_PEERS, type FactsDb } from '@/lib/ingestion/company-facts';
import { tradingCurrency } from '@/lib/fx';
import { priceDayOf } from '@/lib/price-as-of';
import { figuresAt, readCompanyValues, type CompanyValueRow, type NoFigure } from '@/lib/sec/company-value';
import type { SignalRow, TickerSetting } from '@/types/scanner';

const DAY_MS = 86_400_000;

export interface IndustryRow {
  symbol: string;
  value: { cik?: unknown; sic?: unknown; industry?: unknown } | null;
  read_at: string;
}

export interface SizeRank {
  /** 1 is the largest. */
  place: number;
  /** Companies in the industry with a size, this one included. */
  of: number;
  /** More that cannot be placed: the size is not known, or the industry is not. */
  withoutSize: number;
  /** SEC's own words for the industry. */
  industry: string;
  usd: number;
  /** The day the company counted its shares, YYYY-MM-DD. */
  sharesOn: string;
  /** The oldest and newest trading day of the prices behind the sizes compared. Null when the day of any of them is not known. */
  pricesOn: { from: string; to: string } | null;
}

/** The place, or why this company has no size to be placed by. Null when there is nothing to compare it with. */
export type RankAnswer = { rank: SizeRank } | { noSize: NoFigure } | null;

type Priced = Pick<SignalRow, 'symbol' | 'close' | 'sample' | 'priceDay'> & Partial<Pick<SignalRow, 'lastUpdated'>>;
type Scanned = Pick<TickerSetting, 'symbol' | 'isActive' | 'scanEnabled'>;

/**
 * `tickers` is every name Lyra lists; `signals` has only those with a recent price. A name a reader added by hand is listed
 * with its scan off (src/lib/supabase/ticker.ts) and the nightly job never reads a record for it, so it is not waited for.
 */
export function rankBySize(symbol: string, tickers: readonly Scanned[], signals: readonly Priced[], industries: readonly IndustryRow[], values: Record<string, CompanyValueRow>, now: Date): RankAnswer {
  const fresh = new Map(industries.filter((row) => now.getTime() - Date.parse(row.read_at) <= FACT_DAYS * DAY_MS).map((row) => [row.symbol, row.value ?? {}]));
  const prices = new Map(signals.filter((signal) => !signal.sample).map((signal) => [signal.symbol, signal.close]));
  const priceDays = new Map(signals.filter((signal) => !signal.sample).map((signal) => [signal.symbol, priceDayOf(signal)]));
  const notScanned = new Set(tickers.filter((ticker) => ticker.isActive === false || ticker.scanEnabled === false).map((ticker) => ticker.symbol));
  const scanned = [...new Set([...tickers.map((ticker) => ticker.symbol), ...prices.keys()])].filter((name) => !notScanned.has(name) && tradingCurrency(name) === 'USD');
  const mine = fresh.get(symbol);
  if (!mine || typeof mine.sic !== 'string' || typeof mine.industry !== 'string' || !Number.isInteger(mine.cik)) return null;
  if (!prices.has(symbol) || !scanned.includes(symbol) || scanned.some((name) => !fresh.has(name))) return null;

  // One entry a company, by its SEC number, with the size of whichever of its listings has one.
  const companies = new Map<unknown, { usd: number; sharesOn: string; priceOn: string | null } | null>();
  let why: NoFigure = 'not_read_yet';
  for (const name of scanned) {
    const other = fresh.get(name)!;
    const company = other.cik ?? name;
    const price = prices.get(name);
    if (typeof other.sic !== 'string' || (other.sic === mine.sic && price === undefined)) {
      companies.set(company, companies.get(company) ?? null);
      continue;
    }
    if (other.sic !== mine.sic) continue;
    const size = figuresAt(price!, values[name], now.getTime()).companyValue;
    if (name === symbol && size.value === null) why = size.reason;
    companies.set(company, companies.get(company) ?? (size.value === null ? null : { usd: size.value, sharesOn: size.shares.date, priceOn: priceDays.get(name) ?? null }));
  }
  const sized = [...companies.values()].filter((size) => size !== null);
  const ours = companies.get(mine.cik);
  if (!ours) return sized.length >= MIN_PEERS ? { noSize: why } : null;
  if (sized.length <= MIN_PEERS) return null;
  const days = sized.map((size) => size.priceOn).filter((day) => day !== null).sort();
  return {
    rank: {
      place: 1 + sized.filter((size) => size.usd > ours.usd).length,
      of: sized.length,
      withoutSize: companies.size - sized.length,
      industry: mine.industry,
      usd: ours.usd,
      sharesOn: ours.sharesOn,
      pricesOn: days.length === sized.length ? { from: days[0]!, to: days.at(-1)! } : null,
    },
  };
}

interface Query extends PromiseLike<{ data: unknown; error: unknown }> {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  limit(count: number): Query;
}

/** One small read of every scanned company's industry. 'unread' when it did not come back. */
export async function readSizeRank(db: FactsDb | null, symbol: string, tickers: readonly Scanned[], signals: readonly Priced[], now = new Date()): Promise<RankAnswer | 'unread'> {
  if (!db) return 'unread';
  try {
    const [industries, values] = await Promise.all([
      (db.from('company_facts') as Query).select('symbol,value,read_at').eq('fact', 'sits').limit(1000),
      readCompanyValues(),
    ]);
    // The sizes answer a failed read with no rows at all, and once stored there is never none.
    if (industries.error || !Array.isArray(industries.data) || Object.keys(values).length === 0) return 'unread';
    return rankBySize(symbol, tickers, signals, industries.data as IndustryRow[], values, now);
  } catch {
    return 'unread';
  }
}
