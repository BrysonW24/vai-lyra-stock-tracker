/**
 * A company's place by size among the companies Lyra scans in the same industry, for the stock page's "Where it sits".
 *
 * Size is the shares on the company's own SEC report times its latest price (src/lib/sec/company-value.ts), the same
 * figure the heat map uses. The industry is SEC's own code for the company. No other source of size is used.
 *
 * There is no place, and no word of one, when:
 * - a scanned US company's industry has not been read yet: it could belong here, and be larger;
 * - fewer than five other companies in the industry have a size.
 * Two share classes are one company. A company with no size is counted, never ranked past in silence.
 */
import { FACT_DAYS, MIN_PEERS, type FactsDb } from '@/lib/ingestion/company-facts';
import { tradingCurrency } from '@/lib/fx';
import { figuresAt, readCompanyValues, type CompanyValueRow, type NoFigure } from '@/lib/sec/company-value';
import type { SignalRow } from '@/types/scanner';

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
  /** More in the industry whose size is not known. */
  withoutSize: number;
  /** SEC's own words for the industry. */
  industry: string;
  usd: number;
  /** The day the company counted its shares, YYYY-MM-DD. */
  sharesOn: string;
}

/** The place, or why this company has no size to be placed by. Null when there is nothing to compare it with. */
export type RankAnswer = { rank: SizeRank } | { noSize: NoFigure } | null;

type Priced = Pick<SignalRow, 'symbol' | 'close' | 'sample'>;

export function rankBySize(symbol: string, signals: readonly Priced[], industries: readonly IndustryRow[], values: Record<string, CompanyValueRow>, now: Date): RankAnswer {
  const fresh = new Map(industries.filter((row) => now.getTime() - Date.parse(row.read_at) <= FACT_DAYS * DAY_MS).map((row) => [row.symbol, row.value ?? {}]));
  const scanned = signals.filter((signal) => !signal.sample && tradingCurrency(signal.symbol) === 'USD');
  const mine = fresh.get(symbol);
  if (!mine || typeof mine.sic !== 'string' || typeof mine.industry !== 'string' || !Number.isInteger(mine.cik)) return null;
  if (!scanned.some((signal) => signal.symbol === symbol) || scanned.some((signal) => !fresh.has(signal.symbol))) return null;

  // One entry a company, by its SEC number, with the size of whichever of its listings has one.
  const companies = new Map<unknown, { usd: number; sharesOn: string } | null>();
  let why: NoFigure = 'not_read_yet';
  for (const signal of scanned) {
    const other = fresh.get(signal.symbol)!;
    if (other.sic !== mine.sic) continue;
    const size = figuresAt(signal.close, values[signal.symbol], now.getTime()).companyValue;
    if (signal.symbol === symbol && size.value === null) why = size.reason;
    companies.set(other.cik, companies.get(other.cik) ?? (size.value === null ? null : { usd: size.value, sharesOn: size.shares.date }));
  }
  const sized = [...companies.values()].filter((size) => size !== null);
  const ours = companies.get(mine.cik);
  if (!ours) return sized.length >= MIN_PEERS ? { noSize: why } : null;
  if (sized.length <= MIN_PEERS) return null;
  return {
    rank: {
      place: 1 + sized.filter((size) => size.usd > ours.usd).length,
      of: sized.length,
      withoutSize: companies.size - sized.length,
      industry: mine.industry,
      usd: ours.usd,
      sharesOn: ours.sharesOn,
    },
  };
}

interface Query extends PromiseLike<{ data: unknown; error: unknown }> {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  limit(count: number): Query;
}

/** One small read of every scanned company's industry. 'unread' when it did not come back. */
export async function readSizeRank(db: FactsDb | null, symbol: string, signals: readonly Priced[], now = new Date()): Promise<RankAnswer | 'unread'> {
  if (!db) return 'unread';
  try {
    const [industries, values] = await Promise.all([
      (db.from('company_facts') as Query).select('symbol,value,read_at').eq('fact', 'sits').limit(1000),
      readCompanyValues(),
    ]);
    // The sizes answer a failed read with no rows at all, and once stored there is never none.
    if (industries.error || !Array.isArray(industries.data) || Object.keys(values).length === 0) return 'unread';
    return rankBySize(symbol, signals, industries.data as IndustryRow[], values, now);
  } catch {
    return 'unread';
  }
}
