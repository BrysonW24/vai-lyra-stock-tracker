import { cache } from 'react';
import { filedItems } from '@/components/tickers/filed-items';
import { newestResults, olderResults } from '@/components/tickers/results-item';
import { whatIsNew, type NewItem, type NewReason } from '@/components/tickers/what-is-new';
import { awardReason, insiderReason, usSymbols, withoutCopies, type SourcedReason } from '@/lib/ingestion/sourced-reasons';
import { localDayIso } from '@/lib/local-day';
import { keptRead } from '@/lib/reads/kept-read';
import { SCANNED_NAMES } from '@/lib/sec/names';
import { keptFilingIndex, keptFilingsOf, type CompanyFilingIndex } from '@/lib/sec/filings-live';
import { keptQuarters, quartersAreDue, readQuarters, type CompanyQuarters } from '@/lib/sec/read';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Most rows read of one kind. A list that reaches it says so. */
export const MOST_OF_A_KIND = 200;

export interface EventsRead {
  /** Newest first. */
  items: NewItem[];
  /** The kinds that could not be read, in words. A kind that was read and had nothing is not here. */
  failed: string[];
  /** The kinds whose newest rows did not come back, in words, so the rows here are the last ones read, and the day of that. */
  old?: { kind: string; day: string }[];
  /** One of the kinds had more stored than was read. */
  cut: boolean;
  /** When the results here were read (ISO). Missing when none are kept. */
  resultsReadAt?: string;
  /** Deals and funding, which reach back 30 days only: their filings were read, or not. Missing for a company whose filings are never read. */
  filings?: 'read' | 'unread';
  /** The results were asked for again and did not come back, so the rows here are the last ones kept. */
  resultsOld?: boolean;
}

const newestFirst = (items: NewItem[]) => items.sort((a, b) => b.day.localeCompare(a.day));

/** Every quarter's results kept for the company. */
function resultRows(quarters: CompanyQuarters | null, index: CompanyFilingIndex | null): NewItem[] {
  const filings = index?.filings ?? [];
  const newest = newestResults(quarters, filings);
  return [...(newest ? [newest] : []), ...olderResults(quarters, filings)];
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

/** Most time one try may take. */
const TRY_MS = 3_000;

interface RowsRead {
  rows: Row[];
  /** The day they were read. */
  day: string;
}

/**
 * Asks each time, since freshMs is 0, and keeps the last rows for when neither try is answered. Both tables are public
 * and the same for everyone. "Nothing stored" is not kept: later it would say nothing on a day nobody could look.
 */
export const eventRows = () => keptRead<RowsRead>({ freshMs: 0, keep: ({ rows }) => rows.length > 0 });

/** The rows. Throws when they did not come back, or not in time. */
async function rowsOf(query: () => Query): Promise<Row[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, fail) => { timer = setTimeout(() => fail(new Error('too slow')), TRY_MS); });
  try {
    const { data, error } = await Promise.race([query(), late]);
    if (error || !Array.isArray(data)) throw new Error('not read');
    return data as Row[];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Everything dated that Lyra has stored about one US company, for the list behind "Everything older": insider purchases,
 * US government contracts, and each quarter's results beside the year before. The same kinds, words and rules as What is
 * new (what-is-new.ts), with no cut-off by age but one: deals and funding come from the filing list Lyra keeps, which
 * holds 30 days. Reads two small tables and the accounts and filing list already kept: nothing is written, and nobody outside is asked. `withNewestResults` asks for the rest. `last` holds the rows to fall back on.
 */
export async function eventsFor(db: Db | null, symbol: string, now = new Date(), last = eventRows()): Promise<EventsRead> {
  const [name] = usSymbols([symbol]);
  if (!name) return { items: [], failed: [], cut: false };
  const table = (from: string) => db!.from(from) as Query;
  const today = localDayIso(now);
  const ask = async (kind: string, query: () => Query) => {
    const read = db ? await last.ask(async () => ({ rows: await rowsOf(query), day: today }), { now: now.getTime(), key: `${kind}:${name}` }) : null;
    return { kind, rows: read && read.status !== 'failed' ? read.value.rows : null, oldDay: read?.status === 'old' ? read.value.day : null };
  };
  const [insider, contracts, quarters, index, filed] = await Promise.all([
    ask('insider purchases', () => table('insider_buys')
      .select('symbol, role, traded_on, filed_on, shares, value_usd, planned, source_url, read_at')
      .eq('symbol', name).eq('planned', false).order('filed_on', { ascending: false }).limit(MOST_OF_A_KIND)),
    ask('contracts', () => table('gov_awards')
      .select('kind, agency, recipient, tickers, amount_usd, award_date, summary, source_url, read_at')
      // A contract can be stored with no day, and those come first in this order: they would use up the limit.
      .overlaps('tickers', [name]).not('award_date', 'is', null).order('award_date', { ascending: false }).limit(MOST_OF_A_KIND)),
    keptQuarters(name).catch(() => null),
    keptFilingIndex(name).catch(() => null),
    (async () => keptFilingsOf(name, now.getTime()))().catch(() => null),
  ]);
  // Results are read for scanned names only. Nothing kept for one is a gap: not read yet, or the store did not answer.
  const scanned = SCANNED_NAMES.some(([symbol]) => symbol === name);
  const noResults = !quarters && scanned;
  const wanted = new Set([name]);
  const [buys, awards] = [insider.rows, contracts.rows];
  const old = [insider, contracts].flatMap(({ kind, oldDay }) => (oldDay ? [{ kind, day: oldDay }] : []));
  const reasons = [...(buys ?? []).map((row) => insiderReason(row, wanted)), ...(awards ?? []).map((row) => awardReason(row, wanted))]
    .filter((reason): reason is SourcedReason => reason !== null && reason.date <= today);
  return {
    // A steady sort: two items of one day keep the order the reads gave them.
    items: newestFirst([...whatIsNew(withoutCopies(reasons) as NewReason[], null, filedItems(filed)), ...resultRows(quarters, index)]),
    failed: [...(buys ? [] : ['insider purchases']), ...(awards ? [] : ['contracts']), ...(noResults ? ['results'] : [])],
    ...(old.length ? { old } : {}),
    cut: [buys, awards].some((rows) => (rows?.length ?? 0) >= MOST_OF_A_KIND),
    ...(quarters ? { resultsReadAt: quarters.readAt } : {}),
    ...(scanned ? { filings: filed ? 'read' as const : 'unread' as const } : {}),
  };
}

/** True when the company's results are missing or a day old, so they are worth asking for. */
export const resultsAreDue = (events: EventsRead): boolean =>
  events.failed.includes('results') || (events.resultsReadAt !== undefined && quartersAreDue({ readAt: events.resultsReadAt }));

/**
 * The same list once its results have been asked for. The other rows stay as they were read. When the results do not come
 * back, the last ones kept stay, marked as old, and with none kept they are still said to be missing.
 */
export async function withNewestResults(events: EventsRead, symbol: string): Promise<EventsRead> {
  const { quarters, answered } = await readQuarters(symbol).catch(() => ({ quarters: null, answered: false }));
  const index = quarters && (await keptFilingIndex(symbol).catch(() => null));
  const before = events.items.filter((item) => item.kind === 'results');
  const rows = quarters ? resultRows(quarters, index) : answered ? [] : before;
  const readAt = quarters?.readAt ?? (answered ? undefined : events.resultsReadAt);
  return {
    items: newestFirst([...events.items.filter((item) => item.kind !== 'results'), ...rows]),
    // Not answered, and no row to show from before: the results are missing. A row from before is old and not missing.
    failed: [...events.failed.filter((kind) => kind !== 'results'), ...(!answered && rows.length === 0 ? ['results'] : [])],
    ...(events.old ? { old: events.old } : {}),
    cut: events.cut,
    ...(events.filings ? { filings: events.filings } : {}),
    ...(readAt ? { resultsReadAt: readAt } : {}),
    ...(!answered && rows.length > 0 ? { resultsOld: true } : {}),
  };
}

/** What this server last read, for every reader. */
const lastRows = eventRows();

/** Read as things stand at the call. */
export const eventsNow = async (symbol: string): Promise<EventsRead> => eventsFor(await createSupabaseServerClient().catch(() => null), symbol, new Date(), lastRows);

/** Read once a page view. */
export const readEvents = cache(eventsNow);
