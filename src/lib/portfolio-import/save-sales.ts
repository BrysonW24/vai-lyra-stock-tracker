/**
 * Saves the sales of a broker file in the reader's own `sold_lots`. It never stops an import: anything that goes wrong
 * here, the table not being there yet included, comes back as null and the holdings stay as they were saved.
 * Reads and writes go through the RLS client. A row is only ever added or marked undone.
 */
import type { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchAllRows } from '@/lib/supabase/paging';
import { planSales, type SalesPlan, type SoldLot, type StoredLot } from '@/lib/true-return/sold-lots';

type Client = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

export interface Row {
  id: string;
  symbol: string;
  currency: string;
  quantity: number | string;
  bought_on: string | null;
  cost: number | string | null;
  sold_on: string;
  proceeds: number | string;
  trade_number: string | null;
  fingerprint: string;
  piece: number;
}

export const fromRow = (row: Row): StoredLot => ({
  id: row.id,
  symbol: row.symbol,
  currency: row.currency,
  quantity: Number(row.quantity),
  boughtOn: row.bought_on,
  cost: row.cost === null ? null : Number(row.cost),
  soldOn: row.sold_on,
  proceeds: Number(row.proceeds),
  tradeNumber: row.trade_number,
  fingerprint: row.fingerprint,
  piece: row.piece,
});

const toRow = (lot: SoldLot, userId: string) => ({
  user_id: userId,
  symbol: lot.symbol,
  currency: lot.currency,
  quantity: lot.quantity,
  bought_on: lot.boughtOn,
  cost: lot.cost,
  sold_on: lot.soldOn,
  proceeds: lot.proceeds,
  source: 'import',
  trade_number: lot.tradeNumber,
  fingerprint: lot.fingerprint,
  piece: lot.piece,
});

/** Ids go in the address of the request, which has a length limit. */
export const IDS_AT_ONCE = 100;

async function markUndone(supabase: Client, userId: string, ids: string[], at: string | null): Promise<boolean> {
  for (let from = 0; from < ids.length; from += IDS_AT_ONCE) {
    const { error } = await supabase.from('sold_lots').update({ undone_at: at }).eq('user_id', userId).in('id', ids.slice(from, from + IDS_AT_ONCE));
    if (error) return false;
  }
  return true;
}

/** Null when they could not be saved. */
export async function saveSales(supabase: Client, userId: string, lots: SoldLot[]): Promise<Pick<SalesPlan, 'added' | 'already' | 'noPurchase'> | null> {
  try {
    // Every kept row is read and the names picked out here: a name in the request would be in its address.
    const symbols = new Set(lots.map(({ symbol }) => symbol));
    const { rows, complete } = await fetchAllRows<Row>((from, to) =>
      supabase
        .from('sold_lots')
        .select('id, symbol, currency, quantity, bought_on, cost, sold_on, proceeds, trade_number, fingerprint, piece')
        .eq('user_id', userId)
        .is('undone_at', null)
        .order('id')
        .range(from, to));
    if (!complete) return null;
    const { insert, undo, added, already, noPurchase } = planSales(lots, rows.filter(({ symbol }) => symbols.has(symbol)).map(fromRow));
    if (insert.length) {
      // The database refuses a second row for a sale, so the rows a fuller file replaces are undone first, and put
      // back if the new ones do not save. All the new rows go in one request, so a sale is never kept in part.
      const saved = (await markUndone(supabase, userId, undo, new Date().toISOString()))
        && !(await supabase.from('sold_lots').insert(insert.map((lot) => toRow(lot, userId)))).error;
      if (!saved) {
        await markUndone(supabase, userId, undo, null);
        return null;
      }
    }
    return { added, already, ...(noPurchase ? { noPurchase } : {}) };
  } catch {
    return null;
  }
}
