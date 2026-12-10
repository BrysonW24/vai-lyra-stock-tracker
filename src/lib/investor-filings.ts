import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';
import { getInvestors, type Investor, type InvestorAction, type InvestorMove, type InvestorOption } from '@/lib/world-radar';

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
  positions: Position[] | null;
  options: OptionLine[] | null;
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
  return { ...roster, filingType: filing.form, filingDate: filing.filing_date, periodEnd: filing.period_end, moves, options: shown, source: 'sec' };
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
    return filing ? investorFromFiling(inv, filing) : { ...inv, source: 'hand-typed' as const };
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
      .select('manager_id,period_end,filing_date,form,positions,options')
      .order('period_end', { ascending: false })
      .limit(100);
    if (error || !data) return mergeFilings(roster, []);
    return mergeFilings(roster, data as FilingRow[]);
  } catch {
    return mergeFilings(roster, []);
  }
}
