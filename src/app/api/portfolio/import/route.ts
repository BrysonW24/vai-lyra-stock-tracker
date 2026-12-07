import { NextRequest, NextResponse } from 'next/server';
import { lotKey, MAX_IMPORT_ROWS, rowProblem, type IfHeld, type ImportRow } from '@/lib/portfolio-import/parse';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ensureTickerExists } from '@/lib/supabase/ticker';
import { normaliseSymbol } from '@/lib/symbols';

/**
 * Saves the rows a person confirmed from a broker file. It only ever adds, unless `ifHeld` is
 * 'replace' for names already in the book; nothing is removed for a name that did not save whole.
 * Reads and writes go through the RLS client, so a person can only touch their own rows.
 */

interface StoredLot {
  id: string;
  symbol: string;
  average_buy_price: number | string;
  purchase_date: string | null;
  is_active: boolean;
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ ok: false, demo: true, error: 'Supabase not configured - running in demo mode.' });
    }
    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return NextResponse.json({ ok: false, error: 'Sign in to save your portfolio.' }, { status: 401 });

    const body = (await request.json()) as { holdings?: ImportRow[]; ifHeld?: IfHeld };
    if (!Array.isArray(body.holdings) || body.holdings.length === 0 || body.holdings.length > MAX_IMPORT_ROWS) {
      return NextResponse.json({ ok: false, error: `Send between 1 and ${MAX_IMPORT_ROWS} holdings.` }, { status: 400 });
    }
    const replace = body.ifHeld === 'replace';

    const failed: { symbol: string; reason: string }[] = [];
    const wanted = new Map<string, ImportRow[]>();
    for (const sent of body.holdings) {
      const row: ImportRow = { ...sent, symbol: normaliseSymbol(sent?.symbol ?? ''), brokerageFee: sent?.brokerageFee ?? 0 };
      // A null price keeps a holding that has no cost saved; checked against the book below.
      const problem = rowProblem(replace && row.averageBuyPrice === null ? { ...row, averageBuyPrice: 1 } : row);
      if (problem) failed.push({ symbol: row.symbol, reason: problem });
      else wanted.set(row.symbol, [...(wanted.get(row.symbol) ?? []), row]);
    }
    // A name with one bad row is not saved in part.
    for (const { symbol } of failed) wanted.delete(symbol);

    const { data: stored, error: readError } = await supabase
      .from('portfolio_positions')
      .select('id, symbol, average_buy_price, purchase_date, is_active')
      .eq('user_id', user.id);
    if (readError) return NextResponse.json({ ok: false, error: 'Could not read your portfolio. Nothing was changed.' }, { status: 500 });
    const book = [...((stored ?? []) as StoredLot[])];

    const setActive = (id: string, patch: Record<string, unknown>) =>
      supabase.from('portfolio_positions').update(patch).eq('id', id).eq('user_id', user.id);

    let added = 0;
    const held: string[] = [];
    for (const [typed, rows] of wanted) {
      const ticker = await ensureTickerExists(typed);
      if (!ticker.ok) {
        failed.push({ symbol: typed, reason: ticker.error });
        continue;
      }
      const symbol = ticker.symbol;
      const lots = book.filter((lot) => lot.symbol === symbol);
      const active = lots.filter((lot) => lot.is_active);
      if (active.length) {
        held.push(symbol);
        if (!replace) continue;
      }
      // Never a way to add a holding without a cost, or to wipe one that is saved.
      if (rows.some((row) => row.averageBuyPrice === null) && (!active.length || active.some((lot) => Number(lot.average_buy_price) > 0))) {
        failed.push({ symbol, reason: 'The buy price must be more than zero.' });
        continue;
      }

      const byKey = new Map(lots.map((lot) => [lotKey(symbol, lot.purchase_date, Number(lot.average_buy_price)), lot]));
      const values = (row: ImportRow) => ({
        quantity: row.quantity,
        // No cost: keep what is stored (null, or 0 where the older column takes no null).
        average_buy_price: row.averageBuyPrice ?? active[0]!.average_buy_price,
        brokerage_fee: row.brokerageFee,
        purchase_date: row.purchaseDate ?? null,
        is_active: true,
      });
      const written: string[] = [];
      const inPlace: { id: string; row: ImportRow }[] = [];
      let error: string | null = null;

      // New and previously removed lots first; if one fails, put things back as they were.
      for (const row of rows) {
        const match = byKey.get(lotKey(symbol, row.purchaseDate, row.averageBuyPrice));
        if (match?.is_active) {
          inPlace.push({ id: match.id, row });
        } else if (match) {
          const result = await setActive(match.id, values(row));
          if (result.error) error = result.error.message;
          else written.push(match.id);
        } else {
          const result = await supabase
            .from('portfolio_positions')
            .insert({ user_id: user.id, symbol, ...values(row) })
            .select()
            .single();
          if (result.error) error = result.error.message;
          else written.push((result.data as StoredLot).id);
        }
        if (error) break;
      }
      if (error) {
        for (const id of written) await setActive(id, { is_active: false });
        failed.push({ symbol, reason: error });
        continue;
      }

      const keep = new Set([...written, ...inPlace.map((lot) => lot.id)]);
      const rest = [
        ...inPlace.map(({ id, row }) => setActive(id, values(row))),
        ...active.filter((lot) => !keep.has(lot.id)).map((lot) => setActive(lot.id, { is_active: false })),
      ];
      if ((await Promise.all(rest)).some((result) => result.error)) {
        failed.push({ symbol, reason: 'Only part of this holding was replaced. Check it on your portfolio page.' });
        continue;
      }
      added += rows.length;
    }

    return NextResponse.json({ ok: failed.length === 0, added, held, failed });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 });
  }
}
