/**
 * The government contracts small listed companies won (kind `small_contract`, workers/small_contracts): which of
 * them a screen may show, and what the page says they cover.
 */
import { NEW_CONTRACT_KIND, SMALL_CONTRACT_KIND } from '@/lib/ingestion/new-contracts';
import { dayInWords, localDayIso } from '@/lib/local-day';

/**
 * False until the first real night has been checked by hand: each company against its record on USAspending, and each
 * size against another source. Until then the rows are stored and no screen shows them. Turn it on in a change of its own.
 */
export const SMALL_CONTRACTS_CHECKED = false;

type Row = Record<string, unknown>;

/** The one company a stored contract names, or null when it names none or several. */
function onlyTicker(row: Row): string | null {
  const tickers = Array.isArray(row.tickers) ? [...new Set(row.tickers.map((ticker) => String(ticker).toUpperCase()))] : [];
  return tickers.length === 1 ? tickers[0]! : null;
}

/**
 * The stored contracts a screen may use. One a small company won can also be among the week's 25 largest: it is then
 * left out for that row, but only when that row names the same one company, or neither would be shown.
 */
export function shownContracts<T extends Row>(found: readonly T[], checked: boolean = SMALL_CONTRACTS_CHECKED): T[] {
  if (!checked) return found.filter((row) => row.kind !== SMALL_CONTRACT_KIND);
  const key = (row: Row) => `${onlyTicker(row)} ${String(row.source_url)}`;
  const largest = new Set(found.filter((row) => row.kind === NEW_CONTRACT_KIND && onlyTicker(row) !== null).map(key));
  return found.filter((row) => row.kind !== SMALL_CONTRACT_KIND || !largest.has(key(row)));
}

interface WeekRead {
  to: string;
  read: number;
  whole: boolean;
}

const LEFT_OUT = 'Some companies are left out, because their names cannot be matched safely or their size is not known.';
const UNKNOWN = 'Lyra could not check how many of the largest contracts it last read.';
const SOURCE = 'Source: USAspending';
const count = (value: number) => value.toLocaleString('en-US');

function weekOf(value: unknown): WeekRead | null {
  const week = value as Partial<WeekRead> | null;
  return week && typeof week.to === 'string' && /^\d{4}-\d\d-\d\d$/.test(week.to) && Number.isInteger(week.read) && typeof week.whole === 'boolean' ? (week as WeekRead) : null;
}

/** Pure: what the contracts cover, from the job's own record of its last run. A week read in part is always said. */
export function contractCoverage(run: { finished_at?: unknown; payload?: unknown } | null): string[] {
  const payload = (run?.payload ?? null) as { wanted?: unknown; weeks?: unknown } | null;
  const weeks = Array.isArray(payload?.weeks) ? payload.weeks.map(weekOf) : [];
  const finished = typeof run?.finished_at === 'string' ? new Date(run.finished_at) : null;
  if (!finished || Number.isNaN(finished.getTime()) || !Number.isInteger(payload?.wanted) || !weeks.length || weeks.includes(null)) return [UNKNOWN, `${SOURCE}.`, LEFT_OUT];
  const wanted = count(payload!.wanted as number);
  const source = `${SOURCE}, read ${dayInWords(localDayIso(finished))}.`;
  const short = (weeks as WeekRead[]).filter((week) => !week.whole);
  if (!short.length) return [`From the ${wanted} largest contracts signed that week.`, source, LEFT_OUT];
  return [...short.map((week) => `Only ${count(week.read)} of the ${wanted} largest contracts were read for the week to ${dayInWords(week.to)}.`), source, LEFT_OUT];
}

interface RunsQuery extends PromiseLike<{ data: unknown[] | null; error: unknown }> {
  select(columns: string): RunsQuery;
  eq(column: string, value: string): RunsQuery;
  not(column: string, operator: string, value: null): RunsQuery;
  order(column: string, options: { ascending: boolean }): RunsQuery;
  limit(count: number): RunsQuery;
}

/** The same, for the page. Null while no screen shows these contracts, and with no database. `open` is the server's own database client, so this file stays safe for the browser. */
export async function readContractCoverage(open: () => Promise<{ from(table: string): unknown } | null>, checked: boolean = SMALL_CONTRACTS_CHECKED): Promise<string[] | null> {
  if (!checked) return null;
  try {
    const db = await open();
    if (!db) return null;
    // The newest run that ended: one that was stopped from outside never wrote what it read.
    const { data, error } = await (db.from('stock_scanner_runs') as RunsQuery).select('finished_at, payload').eq('job_name', 'small_contracts')
      .not('finished_at', 'is', null).order('started_at', { ascending: false }).limit(1);
    return contractCoverage(error ? null : ((data?.[0] as Parameters<typeof contractCoverage>[0]) ?? null));
  } catch {
    return contractCoverage(null);
  }
}
