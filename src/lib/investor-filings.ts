import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';
import { getInvestors, type Investor, type InvestorAction, type InvestorMove, type InvestorOption } from '@/lib/world-radar';

interface Position {
  cusip: string;
  symbol: string | null;
  name: string;
  weight_pct: number | null;
  action: string;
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
  cik?: string | number | null;
  accession?: string | null;
  positions: Position[] | null;
  options: OptionLine[] | null;
}

const ACTIONS: Record<string, InvestorAction> = { new: 'new', increase: 'increase', reduce: 'reduce', exit: 'exit', hold: 'hold', unknown: 'listed' };

/** One manager's newest filing as the page's Investor shape. The roster supplies the words; the filing supplies every number and date. */
/** The filing's own page on sec.gov: .../edgar/data/<cik>/<accession without dashes>/. Null when either is missing or not plain digits. */
export function filingUrl(cik: unknown, accession: unknown): string | null {
  const c = String(cik ?? '').replace(/^0+/, '');
  const a = String(accession ?? '').replace(/-/g, '');
  return /^\d+$/.test(c) && /^\d{18}$/.test(a) ? `https://www.sec.gov/Archives/edgar/data/${c}/${a}/` : null;
}

export function investorFromFiling(roster: Investor, filing: FilingRow): Investor {
  const options = filing.options ?? [];
  const optionFor = (cusip: string) => options.filter((o) => o.cusip === cusip);
  const moves: InvestorMove[] = (filing.positions ?? []).map((p) => {
    const beside = optionFor(p.cusip)
      .filter((o) => o.pct_of_shares_book != null)
      .map((o) => `${o.kind} options on it worth ${o.pct_of_shares_book!.toFixed(1)}% of the shares book`);
    return {
      symbol: p.symbol ?? '',
      name: p.name,
      action: ACTIONS[p.action] ?? 'listed',
      ...(p.weight_pct != null ? { weightPct: Math.round(p.weight_pct * 1000) / 1000 } : {}),
      ...(beside.length ? { note: `Also reports ${beside.join(' and ')} - not counted in the weight.` } : {}),
    };
  });
  const shown: InvestorOption[] = options
    .filter((o) => o.pct_of_shares_book != null)
    .map((o) => ({ symbol: o.symbol ?? '', name: o.name, kind: o.kind, pctOfSharesBook: o.pct_of_shares_book! }));
  const url = filingUrl(filing.cik ?? roster.cik, filing.accession);
  return { ...roster, filingType: filing.form, filingDate: filing.filing_date, periodEnd: filing.period_end, moves, options: shown, source: 'sec', ...(url ? { filingUrl: url } : {}) };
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

export async function getInvestorsLive(): Promise<Investor[]> {
  const roster = getInvestors();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return mergeFilings(roster, []);
  try {
    const supabase = createClient(url, key, { auth: { persistSession: false } });
    const { data, error } = await supabase
      .from('investor_filings')
      .select('manager_id,period_end,filing_date,form,cik,accession,positions,options')
      .order('period_end', { ascending: false })
      .limit(100);
    if (error || !data) return mergeFilings(roster, []);
    return mergeFilings(roster, data as FilingRow[]);
  } catch {
    return mergeFilings(roster, []);
  }
}
