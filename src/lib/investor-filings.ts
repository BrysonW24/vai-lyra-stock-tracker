import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';
import { cacheGet, cacheSet } from '@/lib/cache';
import { getInvestors, storedFundMoves, type FundFilingsStatus, type StoredFundMove, type Investor, type InvestorAction, type InvestorMove, type InvestorOption } from '@/lib/world-radar';

interface Position {
  cusip: string;
  symbol: string | null;
  name: string;
  weight_pct: number | null;
  action: string;
  shares?: number | null;
  prev_shares?: number | null;
  share_class?: string | null;
}
interface OptionLine {
  cusip: string;
  symbol: string | null;
  name: string;
  kind: 'put' | 'call';
  pct_of_shares_book: number | null;
}
export interface FilingRow {
  manager_id: string;
  period_end: string;
  filing_date: string;
  form: string;
  cik?: string | null;
  accession?: string | null;
  positions: Position[] | null;
  options: OptionLine[] | null;
}

/** The filing's EDGAR index page. Only built from a CIK and an accession number in their exact shapes, so a bad stored value gives no link rather than a wrong one. */
export function edgarFilingUrl(cik: string | null | undefined, accession: string | null | undefined): string | null {
  if (!cik || !accession || !/^\d{1,10}$/.test(cik) || !/^\d{10}-\d{2}-\d{6}$/.test(accession)) return null;
  return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replace(/-/g, '')}/${accession}-index.htm`;
}

const ACTIONS: Record<string, InvestorAction> = { new: 'new', increase: 'increase', reduce: 'reduce', exit: 'exit', options_only: 'sold_options', hold: 'hold', unknown: 'listed' };

/**
 * How far a share count moved between two filings, in percent. A count that doubled or halved, or more, gives none:
 * a share split does that too, the filing does not say which, and "+900%" would read as a purchase.
 */
export function shareChangePct(shares: number | null | undefined, before: number | null | undefined): number | null {
  if (!shares || !before) return null;
  const ratio = shares / before;
  return ratio > 0.5 && ratio < 2 ? Math.round((ratio - 1) * 100) : null;
}

/** One manager's newest filing as the page's Investor shape. The roster supplies the words; the filing supplies every number and date. */
export function investorFromFiling(roster: Investor, filing: FilingRow): Investor {
  const options = filing.options ?? [];
  const optionFor = (cusip: string) => options.filter((o) => o.cusip === cusip);
  const moves: InvestorMove[] = (filing.positions ?? []).map((p) => {
    const beside = optionFor(p.cusip)
      .filter((o) => o.pct_of_shares_book != null)
      .map((o) => `${o.kind} options over shares worth ${o.pct_of_shares_book!.toFixed(1)}% of its share book`);
    // A name with no shares left but options still reported is not "exited": the book holds calls or puts on it.
    const kinds = [...new Set(optionFor(p.cusip).map((o) => o.kind))];
    const changePct = p.action === 'increase' || p.action === 'reduce' ? shareChangePct(p.shares, p.prev_shares) : null;
    const soldButOptions = p.action === 'options_only' || (p.action === 'exit' && kinds.length > 0);
    return {
      symbol: p.symbol ?? '',
      name: p.name,
      action: soldButOptions ? 'sold_options' : (ACTIONS[p.action] ?? 'listed'),
      ...(soldButOptions && kinds.length ? { optionsHeld: kinds.map((k) => `${k}s`).join(' and ') } : {}),
      ...(p.share_class ? { shareClass: p.share_class } : {}),
      ...(p.weight_pct != null ? { weightPct: Math.round(p.weight_pct * 1000) / 1000 } : {}),
      ...(changePct != null ? { changePct } : {}),
      ...(p.shares != null ? { shares: p.shares } : {}),
      ...(p.prev_shares != null ? { sharesBefore: p.prev_shares } : {}),
      ...(beside.length ? { note: `Also reports ${beside.join(' and ')}. That is the value of the shares the options cover, not what the options cost, and it is not counted in the weight.` } : {}),
    };
  });
  const shown: InvestorOption[] = options
    .filter((o) => o.pct_of_shares_book != null)
    .map((o) => ({ symbol: o.symbol ?? '', name: o.name, kind: o.kind, pctOfSharesBook: o.pct_of_shares_book! }));
  return { ...roster, filingType: filing.form, filingDate: filing.filing_date, periodEnd: filing.period_end, moves, options: shown, source: 'sec', ...(edgarFilingUrl(filing.cik, filing.accession) ? { filingUrl: edgarFilingUrl(filing.cik, filing.accession)! } : {}) };
}

/** The roster with each manager's newest stored filing; a manager with none keeps the hand-typed list, marked as such. */
export function mergeFilings(roster: Investor[], rows: FilingRow[]): Investor[] {
  const newest = new Map<string, FilingRow>();
  for (const row of rows) {
    const held = newest.get(row.manager_id);
    if (!held || row.period_end > held.period_end) newest.set(row.manager_id, row);
  }
  return roster.map((inv) => {
    const filing = newest.get(inv.id);
    if (!filing) return { ...inv, source: 'hand-typed' as const };
    const read = investorFromFiling(inv, filing);
    // The changes are against the filing stored before this one. If that is more than a quarter back, say so.
    const before = rows.filter((r) => r.manager_id === inv.id && r.period_end < filing.period_end).sort((a, b) => b.period_end.localeCompare(a.period_end))[0];
    const gapDays = before ? (Date.parse(filing.period_end) - Date.parse(before.period_end)) / 86_400_000 : 0;
    const withBefore = before ? { ...read, previousPeriodEnd: before.period_end } : read;
    return gapDays > 120 ? { ...withBefore, comparedWithPeriod: before!.period_end } : withBefore;
  });
}

const CACHE_KEY = 'investor-filings:v2';
const CACHE_SECONDS = 300;
/** The most a whole read may take, in total across its queries: a page waits up to 3 seconds, the chat up to 8. */
export const PAGE_READ_MS = 3000;
export const CHAT_READ_MS = 8000;
/** After a failed read, further reads fail at once for this long, so an outage does not stall every page. Never stored as an empty list. */
const FAILURE_MEMORY_MS = 15_000;
let failedUntil = 0;
/** How many of a manager's newest filings are read: the newest, and the one its changes are compared with. */
const FILINGS_PER_MANAGER = 2;
/** Rows asked for in the one shared query: room for several quarters of every manager. */
const ROWS_PER_MANAGER = 6;
const COLUMNS = 'manager_id,period_end,filing_date,form,cik,accession,positions,options';

function withTimeout<T>(work: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    Promise.resolve(work).then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

function newestPerManager(rows: FilingRow[]): FilingRow[] {
  const by = new Map<string, FilingRow[]>();
  for (const row of rows) by.set(row.manager_id, [...(by.get(row.manager_id) ?? []), row]);
  return [...by.values()].flatMap((list) => list.sort((a, b) => b.period_end.localeCompare(a.period_end)).slice(0, FILINGS_PER_MANAGER));
}

/** The newest two filings of every manager, or null when they could not be read (an error, or no answer in time). */
async function readFilingRows(managerIds: string[], deadline: number): Promise<FilingRow[] | null> {
  const left = () => Math.max(1, deadline - Date.now());
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const limit = managerIds.length * ROWS_PER_MANAGER;
  const main = await withTimeout(supabase.from('investor_filings').select(COLUMNS).in('manager_id', managerIds).order('period_end', { ascending: false }).limit(limit), left());
  if (main.error || !main.data) return null;
  let rows = main.data as FilingRow[];
  // One shared newest-first limit can cut a manager whose filings are older than everyone else's off the end. If the
  // answer was full, any manager with fewer than two filings in it is read on its own.
  if (rows.length >= limit) {
    const short = managerIds.filter((id) => rows.filter((row) => row.manager_id === id).length < FILINGS_PER_MANAGER);
    const own = await Promise.all(short.map((id) => withTimeout(supabase.from('investor_filings').select(COLUMNS).eq('manager_id', id).order('period_end', { ascending: false }).limit(FILINGS_PER_MANAGER), left())));
    if (own.some((read) => read.error || !read.data)) return null;
    rows = [...rows.filter((row) => !short.includes(row.manager_id)), ...own.flatMap((read) => read.data as FilingRow[])];
  }
  return newestPerManager(rows);
}

/**
 * The roster with each manager's newest read filing, whether the read failed, and whether a database is connected at all.
 * A failed read is told apart from "nothing synced yet": the first is an error to show, the second falls back to the
 * hand-typed roster. One query for every manager, kept five minutes and shared by every page and the AI; a failure is
 * never kept (it is remembered for 15 seconds so an outage does not stall every page), and a read that outlasts its budget
 * counts as failed: 3 seconds for a page (PAGE_READ_MS), 8 for the chat and the AI tools (CHAT_READ_MS).
 */
export async function getInvestorsRead(budgetMs: number = PAGE_READ_MS): Promise<{ investors: Investor[]; failed: boolean; connected: boolean }> {
  const roster = getInvestors();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return { investors: mergeFilings(roster, []), failed: false, connected: false };
  const kept = await cacheGet<FilingRow[]>(CACHE_KEY);
  if (kept) return { investors: mergeFilings(roster, kept), failed: false, connected: true };
  if (Date.now() < failedUntil) return { investors: mergeFilings(roster, []), failed: true, connected: true };
  const failedRead = () => {
    failedUntil = Date.now() + FAILURE_MEMORY_MS;
    return { investors: mergeFilings(roster, []), failed: true, connected: true };
  };
  try {
    const rows = await readFilingRows(roster.map((manager) => manager.id), Date.now() + budgetMs);
    if (!rows) return failedRead();
    await cacheSet(CACHE_KEY, rows, CACHE_SECONDS);
    return { investors: mergeFilings(roster, rows), failed: false, connected: true };
  } catch {
    return failedRead();
  }
}

/**
 * The positions funds reported in their stored SEC filings, and whether they could be read. Empty moves with status
 * 'failed' or 'not-connected' mean "could not look", which is not the same as "no fund backs it": say which.
 */
export async function getFundMovesRead(budgetMs: number = PAGE_READ_MS): Promise<{ moves: StoredFundMove[]; status: FundFilingsStatus }> {
  const { investors, failed, connected } = await getInvestorsRead(budgetMs);
  if (!connected) return { moves: [], status: 'not-connected' };
  if (failed) return { moves: [], status: 'failed' };
  return { moves: storedFundMoves(investors), status: 'read' };
}

/** Just the moves, for callers that only score with them. No stored filing, a failed read or no database: none. */
export async function getStoredFundMoves(): Promise<StoredFundMove[]> {
  return (await getFundMovesRead()).moves;
}

export async function getInvestorsLive(): Promise<Investor[]> {
  return (await getInvestorsRead()).investors;
}
