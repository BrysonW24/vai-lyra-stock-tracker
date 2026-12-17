import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';
import { getInvestors, storedFundMoves, type StoredFundMove, type Investor, type InvestorAction, type InvestorMove, type InvestorOption } from '@/lib/world-radar';

interface Position {
  cusip: string;
  symbol: string | null;
  name: string;
  weight_pct: number | null;
  action: string;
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
    const soldButOptions = p.action === 'options_only' || (p.action === 'exit' && kinds.length > 0);
    return {
      symbol: p.symbol ?? '',
      name: p.name,
      action: soldButOptions ? 'sold_options' : (ACTIONS[p.action] ?? 'listed'),
      ...(soldButOptions && kinds.length ? { optionsHeld: kinds.map((k) => `${k}s`).join(' and ') } : {}),
      ...(p.share_class ? { shareClass: p.share_class } : {}),
      ...(p.weight_pct != null ? { weightPct: Math.round(p.weight_pct * 1000) / 1000 } : {}),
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
    return gapDays > 120 ? { ...read, comparedWithPeriod: before!.period_end } : read;
  });
}

/**
 * The roster with each manager's newest read filing, and whether the read failed. A failed read is told apart
 * from "nothing synced yet": the first is an error to show, the second falls back to the hand-typed roster.
 */
export async function getInvestorsRead(): Promise<{ investors: Investor[]; failed: boolean }> {
  const roster = getInvestors();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { investors: mergeFilings(roster, []), failed: false };
  try {
    const supabase = createClient(url, key, { auth: { persistSession: false } });
    // The newest two filings of EACH manager (the second is what the newest is compared with). One shared
    // newest-first limit would let a manager with many filings push another off the end of the list.
    const reads = await Promise.all(
      roster.map((manager) =>
        supabase
          .from('investor_filings')
          .select('manager_id,period_end,filing_date,form,cik,accession,positions,options')
          .eq('manager_id', manager.id)
          .order('period_end', { ascending: false })
          .limit(2),
      ),
    );
    if (reads.some((read) => read.error || !read.data)) return { investors: mergeFilings(roster, []), failed: true };
    return { investors: mergeFilings(roster, reads.flatMap((read) => read.data as FilingRow[])), failed: false };
  } catch {
    return { investors: mergeFilings(roster, []), failed: true };
  }
}

/**
 * The positions funds reported in their stored SEC filings, for anything that scores, explains or tells the AI a
 * name is backed by a fund. Empty when nothing is stored or the read fails: then no fund claim is made anywhere.
 */
export async function getStoredFundMoves(): Promise<StoredFundMove[]> {
  const { investors, failed } = await getInvestorsRead();
  return failed ? [] : storedFundMoves(investors);
}

export async function getInvestorsLive(): Promise<Investor[]> {
  return (await getInvestorsRead()).investors;
}
