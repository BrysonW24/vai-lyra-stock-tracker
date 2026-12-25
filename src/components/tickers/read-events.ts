import { cache } from 'react';
import { newestResults, olderResults } from '@/components/tickers/results-item';
import { whatIsNew, type NewItem, type NewReason } from '@/components/tickers/what-is-new';
import { awardReason, insiderReason, usSymbols, withoutCopies, type SourcedReason } from '@/lib/ingestion/sourced-reasons';
import { localDayIso } from '@/lib/local-day';
import { SCANNED_NAMES } from '@/lib/sec/names';
import { keptFilingIndex } from '@/lib/sec/filings-live';
import { keptQuarters } from '@/lib/sec/read';
import { shownContracts } from '@/lib/small-contracts';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Most rows read of one kind. A list that reaches it says so. */
export const MOST_OF_A_KIND = 200;

export interface EventsRead {
  /** Newest first. */
  items: NewItem[];
  /** The kinds that could not be read, in words. A kind that was read and had nothing is not here. */
  failed: string[];
  /** One of the kinds had more stored than was read. */
  cut: boolean;
}

type Row = Record<string, unknown>;
interface Query extends PromiseLike<{ data: unknown; error: unknown }> {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  in(column: string, values: readonly string[]): Query;
  overlaps(column: string, values: string[]): Query;
  not(column: string, operator: string, value: unknown): Query;
  order(column: string, options: { ascending: boolean }): Query;
  limit(count: number): Query;
}
interface Db {
  from(table: string): unknown;
}

/** The rows, or null when they did not come back. */
async function rowsOf(query: () => Query): Promise<Row[] | null> {
  try {
    const { data, error } = await query();
    return error || !Array.isArray(data) ? null : (data as Row[]);
  } catch {
    return null;
  }
}

/**
 * Everything dated that Lyra has stored about one US company, for the list behind "Everything older": insider purchases,
 * US government contracts, and each quarter's results beside the year before. The same kinds, words and rules as What is
 * new (what-is-new.ts), with no cut-off by age. Deals and money raised have no source yet. Reads two small tables and the
 * accounts already kept: nothing is written, and nobody outside is asked.
 */
export async function eventsFor(db: Db | null, symbol: string, now = new Date()): Promise<EventsRead> {
  const [name] = usSymbols([symbol]);
  if (!name) return { items: [], failed: [], cut: false };
  const table = (from: string) => db!.from(from) as Query;
  const [buys, awards, quarters, index] = await Promise.all([
    db && rowsOf(() => table('insider_buys')
      .select('symbol, role, traded_on, filed_on, shares, value_usd, planned, source_url, read_at')
      .eq('symbol', name).eq('planned', false).order('filed_on', { ascending: false }).limit(MOST_OF_A_KIND)),
    db && rowsOf(() => table('gov_awards')
      .select('kind, agency, recipient, tickers, amount_usd, award_date, summary, source_url, read_at')
      // A contract can be stored with no day, and those come first in this order: they would use up the limit.
      .overlaps('tickers', [name]).not('award_date', 'is', null).order('award_date', { ascending: false }).limit(MOST_OF_A_KIND)),
    keptQuarters(name).catch(() => null),
    keptFilingIndex(name).catch(() => null),
  ]);
  // Results are read for scanned names only. Nothing kept for one is a gap: not read yet, or the store did not answer.
  const noResults = !quarters && SCANNED_NAMES.some(([scanned]) => scanned === name);
  const wanted = new Set([name]);
  const today = localDayIso(now);
  const reasons = [...(buys ?? []).map((row) => insiderReason(row, wanted)), ...shownContracts(awards ?? []).map((row) => awardReason(row, wanted))]
    .filter((reason): reason is SourcedReason => reason !== null && reason.date <= today);
  const filings = index?.filings ?? [];
  const newest = newestResults(quarters, filings);
  const items = [...whatIsNew(withoutCopies(reasons) as NewReason[], newest), ...olderResults(quarters, filings)];
  return {
    // A steady sort: two items of one day keep the order the reads gave them.
    items: items.sort((a, b) => b.day.localeCompare(a.day)),
    failed: [...(buys ? [] : ['insider purchases']), ...(awards ? [] : ['contracts']), ...(noResults ? ['results'] : [])],
    cut: [buys, awards].some((rows) => (rows?.length ?? 0) >= MOST_OF_A_KIND),
  };
}

/** Read as things stand at the call. */
export const eventsNow = async (symbol: string): Promise<EventsRead> => eventsFor(await createSupabaseServerClient().catch(() => null), symbol);

/** Read once a page view. */
export const readEvents = cache(eventsNow);
