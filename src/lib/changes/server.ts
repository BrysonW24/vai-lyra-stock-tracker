import type { SupabaseClient } from '@supabase/supabase-js';
import { companyLine, knownGroupName } from '@/lib/group-names';
import { accountTradeCurrency } from '@/lib/symbols';
import { buildChanges, type AddRecord, type MadeChange, type TargetNow, type TradeRecord } from './made';

/**
 * The account side of "Changes Lyra made". Trades confirmed in Ask come from user_trade_logs (source
 * 'chat'); watchlist and portfolio adds from confirmed_changes (migration 118). Until 118 is applied the
 * adds read as none and every write here is skipped, so the page lists the Ask trades alone, with no error.
 */

/** PostgREST / Postgres codes for a table that is not there yet. */
const NO_TABLE = new Set(['42P01', 'PGRST205']);
const missingTable = (error: { code?: string; message?: string } | null) =>
  !!error && (NO_TABLE.has(String(error.code ?? '')) || /confirmed_changes.*(does not exist|schema cache)/i.test(error.message ?? ''));

const READ_LIMIT = 50;

export class ChangesUnavailable extends Error {}

type AddRow = {
  id: string; kind: 'add_watchlist' | 'add_portfolio'; symbol: string; quantity: number | null; price: number | null;
  target_id: string; created_at: string; undone_at: string | null;
};

export interface MadeChangesRead {
  changes: MadeChange[];
  /** False while migration 118 is not applied: only the Ask trades can be listed. */
  addsListed: boolean;
}

/** The signed-in reader's changes, newest first. Throws ChangesUnavailable when a read fails. */
export async function readMadeChanges(supabase: SupabaseClient, userId: string): Promise<MadeChangesRead> {
  const [trades, adds] = await Promise.all([
    supabase
      .from('user_trade_logs')
      .select('id, symbol, quantity_delta, fill_price, currency, status, source, created_at')
      .eq('user_id', userId)
      .eq('source', 'chat')
      .order('created_at', { ascending: false })
      .limit(READ_LIMIT),
    supabase
      .from('confirmed_changes')
      .select('id, kind, symbol, quantity, price, target_id, created_at, undone_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(READ_LIMIT),
  ]);
  if (trades.error) throw new ChangesUnavailable(trades.error.message);
  if (adds.error && !missingTable(adds.error)) throw new ChangesUnavailable(adds.error.message);
  const addRows = (adds.error ? [] : (adds.data ?? [])) as AddRow[];

  const targets = new Map<string, TargetNow>();
  const ids = (kind: AddRow['kind']) => [...new Set(addRows.filter((row) => row.kind === kind).map((row) => row.target_id))];
  const watchIds = ids('add_watchlist');
  const holdingIds = ids('add_portfolio');
  const [watch, holdings] = await Promise.all([
    watchIds.length
      ? supabase.from('watchlist_items').select('id, is_active, created_at').eq('user_id', userId).in('id', watchIds)
      : Promise.resolve({ data: [], error: null }),
    holdingIds.length
      ? supabase.from('portfolio_positions').select('id, is_active, quantity, average_buy_price').eq('user_id', userId).in('id', holdingIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (watch.error || holdings.error) throw new ChangesUnavailable((watch.error ?? holdings.error)!.message);
  for (const row of (watch.data ?? []) as Array<{ id: string; is_active: boolean | null; created_at: string | null }>) {
    targets.set(row.id, { active: row.is_active !== false, addedAt: row.created_at });
  }
  for (const row of (holdings.data ?? []) as Array<{ id: string; is_active: boolean | null; quantity: number | null; average_buy_price: number | null }>) {
    targets.set(row.id, { active: row.is_active !== false, quantity: row.quantity, price: row.average_buy_price });
  }

  const changes = buildChanges({
    adds: addRows.map((row): AddRecord => ({
      id: row.id, kind: row.kind, symbol: row.symbol, quantity: row.quantity, price: row.price,
      target: row.target_id, at: row.created_at, undoneAt: row.undone_at,
    })),
    trades: ((trades.data ?? []) as TradeRecord[]).map((trade) => ({ ...trade, currency: accountTradeCurrency(trade.symbol, trade.currency) })),
    targets,
  });
  const companies = await companyLines(supabase, changes.map((change) => change.symbol));
  return { changes: changes.map((change) => ({ ...change, company: companies.get(change.symbol) ?? null })), addsListed: !adds.error };
}

/** Each name's company and group, for the row's second line. A failed read only leaves the names off. */
async function companyLines(supabase: SupabaseClient, symbols: string[]): Promise<Map<string, string>> {
  const lines = new Map<string, string>();
  const unique = [...new Set(symbols)];
  if (!unique.length) return lines;
  try {
    const { data } = await supabase.from('stock_tickers').select('symbol, company_name, category').in('symbol', unique);
    for (const row of (data ?? []) as Array<{ symbol: string; company_name: string | null; category: string | null }>) {
      const line = companyLine(row.company_name && row.company_name !== row.symbol ? row.company_name : null, knownGroupName(row.category));
      if (line) lines.set(row.symbol, line);
    }
  } catch {
    // Rows show without a company line.
  }
  return lines;
}

/**
 * Note an add the reader confirmed on an Ask card. Best-effort: the add itself already went through,
 * and a database without migration 118 (or any failed write) must never turn it into an error.
 */
export async function recordConfirmedAdd(supabase: SupabaseClient, userId: string, add: {
  kind: 'add_watchlist' | 'add_portfolio';
  symbol: string;
  targetId: string;
  quantity?: number | null;
  price?: number | null;
}): Promise<void> {
  try {
    await supabase.from('confirmed_changes').insert([{
      user_id: userId,
      kind: add.kind,
      symbol: add.symbol,
      target_id: add.targetId,
      quantity: add.quantity ?? null,
      price: add.price ?? null,
    }]);
  } catch {
    // Nothing to do: the list simply will not show this add.
  }
}

/** Mark the newest open Ask add of this row as undone. Best-effort, like recordConfirmedAdd. */
export async function markConfirmedAddUndone(supabase: SupabaseClient, userId: string, kind: 'add_watchlist' | 'add_portfolio', targetId: string): Promise<void> {
  try {
    const { data, error } = await supabase
      .from('confirmed_changes')
      .select('id')
      .eq('user_id', userId)
      .eq('kind', kind)
      .eq('target_id', targetId)
      .is('undone_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return;
    await supabase.from('confirmed_changes').update({ undone_at: new Date().toISOString() }).eq('id', (data as { id: string }).id).eq('user_id', userId);
  } catch {
    // The row stays as it was; the page then says the name is no longer there instead of Undone.
  }
}
