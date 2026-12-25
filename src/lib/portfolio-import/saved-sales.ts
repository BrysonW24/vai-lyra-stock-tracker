/**
 * Lists, removes and puts back the sales in a person's own `sold_lots`. Reads and writes go through the RLS client.
 * Removing only marks the rows (`undone_at`), the one column a signed-in person can change; nothing is deleted.
 * Every id goes to the database in a request between servers, and never a share, a price or a day.
 */
import type { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchAllRows } from '@/lib/supabase/paging';
import { rowsOfSales, savedSales, type SavedLot, type SavedSale } from '@/lib/true-return/saved-sales';
import { fromRow, IDS_AT_ONCE, type Row } from './save-sales';

type Client = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

/** `undoneAt` null reads the sales that count; a time reads the rows one removal marked. */
async function readLots(supabase: Client, userId: string, undoneAt: string | null): Promise<SavedLot[] | null> {
  const { rows, complete } = await fetchAllRows<Row & { created_at: string }>((from, to) => {
    const mine = supabase
      .from('sold_lots')
      .select('id, symbol, currency, quantity, bought_on, cost, sold_on, proceeds, trade_number, fingerprint, piece, created_at')
      .eq('user_id', userId)
      .eq('source', 'import');
    return (undoneAt === null ? mine.is('undone_at', null) : mine.eq('undone_at', undoneAt)).order('id').range(from, to);
  });
  return complete ? rows.map((row) => ({ ...fromRow(row), savedAt: row.created_at })) : null;
}

/** Null when they could not all be read, which is never shown as none. */
export async function listSales(supabase: Client, userId: string): Promise<SavedSale[] | null> {
  const lots = await readLots(supabase, userId, null);
  return lots && savedSales(lots);
}

/** `gone`: one of them was no longer there. `failed`: nothing changed. `partly`: some were marked and could not be put back. */
export type Removal = { ok: true; removedAt: string } | { ok: false; why: 'gone' | 'failed' | 'partly' };

/** Removes these sales, or none of them. */
export async function removeSales(supabase: Client, userId: string, ids: string[]): Promise<Removal> {
  const lots = await readLots(supabase, userId, null);
  if (!lots) return { ok: false, why: 'failed' };
  const rows = rowsOfSales(lots, ids);
  if (!rows) return { ok: false, why: 'gone' };
  const removedAt = new Date().toISOString();
  for (let from = 0; from < rows.length; from += IDS_AT_ONCE) {
    const { error } = await supabase
      .from('sold_lots')
      .update({ undone_at: removedAt })
      .eq('user_id', userId)
      .is('undone_at', null)
      .in('id', rows.slice(from, from + IDS_AT_ONCE).map(({ id }) => id));
    if (!error) continue;
    const back = await supabase.from('sold_lots').update({ undone_at: null }).eq('user_id', userId).eq('undone_at', removedAt);
    return { ok: false, why: back.error ? 'partly' : 'failed' };
  }
  return { ok: true, removedAt };
}

/**
 * Puts back what one removal marked. Refused when a later import has saved sales of the same share: which purchase a
 * sale used depends on the sales before it, so the old rows beside the new ones could count one purchase twice.
 */
export async function putBackSales(supabase: Client, userId: string, removedAt: string): Promise<{ ok: true } | { ok: false; why: 'newer' | 'failed' }> {
  const [marked, live] = await Promise.all([readLots(supabase, userId, removedAt), readLots(supabase, userId, null)]);
  if (!marked?.length || !live) return { ok: false, why: 'failed' };
  const shares = new Set(marked.map(({ symbol }) => symbol));
  if (live.some(({ symbol, savedAt }) => shares.has(symbol) && Date.parse(savedAt) >= Date.parse(removedAt))) return { ok: false, why: 'newer' };
  // One statement, so all of them come back or none does.
  const { error } = await supabase.from('sold_lots').update({ undone_at: null }).eq('user_id', userId).eq('undone_at', removedAt);
  return error ? { ok: false, why: 'failed' } : { ok: true };
}
