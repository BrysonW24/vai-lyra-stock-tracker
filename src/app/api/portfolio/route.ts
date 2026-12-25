import { NextRequest, NextResponse } from 'next/server';
import { readSave, BOOK_SAVE_BYTES } from '@/lib/api/body';
import { saveRefused } from '@/lib/api/save-refused';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ensureTickerExists } from '@/lib/supabase/ticker';
import { markConfirmedAddUndone, recordConfirmedAdd } from '@/lib/changes/server';

/**
 * Portfolio write API. Uses the cookie-aware (RLS-enforced) Supabase client and the
 * signed-in user - NOT the service role - so a user can only ever write/delete their
 * own rows. Every insert is stamped with user_id = auth.uid(), which the RLS insert
 * policy (`auth.uid() = user_id`) requires. Falls back to a demo response when Supabase
 * isn't configured.
 */

interface AddPortfolioRequest {
  symbol: string;
  quantity: number | string;
  /** What was paid per share. Null or empty keeps the holding with no cost saved (shown as "No cost saved", never as a free position). */
  averageBuyPrice: number | string | null;
  brokerageFee?: number | string;
  purchaseDate?: string;
  notes?: string;
  /** 'chat' when an Ask confirm card sent it, so Changes Lyra made can list it (and its undo). */
  source?: string;
}

interface ReplacePortfolioRequest {
  holdings: Array<{
    symbol: string;
    quantity: number | string;
    /** Null, empty or left out keeps the holding with no cost saved, as POST does. 0 is still refused. */
    averageBuyPrice?: number | string | null;
    brokerageFee?: number | string;
    purchaseDate?: string;
    notes?: string;
  }>;
}

interface DeletePortfolioRequest {
  id: string;
  /** 'chat' when an Ask confirm card sent it, so Changes Lyra made can list it (and its undo). */
  source?: string;
}

const demoResponse = () =>
  NextResponse.json(
    {
      ok: false,
      demo: true,
      error: 'Supabase not configured - running in demo mode. Add NEXT_PUBLIC_SUPABASE_URL + anon key to enable persistence.',
    },
    { status: 200 },
  );

const NOT_SAVED = 'Lyra could not save the new holdings, so check your portfolio before you try again.';

const unauthenticated = () =>
  NextResponse.json({ ok: false, error: 'Sign in to save your portfolio.' }, { status: 401 });

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();

    const body = (await request.json()) as AddPortfolioRequest;

    if (!body.symbol || body.quantity === undefined || body.averageBuyPrice === undefined) {
      return NextResponse.json(
        { ok: false, error: 'Missing required fields: symbol, quantity, averageBuyPrice' },
        { status: 400 },
      );
    }

    const quantity = parseFloat(String(body.quantity));
    // No cost saved: an empty or null price. A typed price still has to be a real number above zero;
    // 0 is not "no cost", it is a free position, so it is still refused.
    const noCost = body.averageBuyPrice === null || String(body.averageBuyPrice).trim() === '';
    const averageBuyPrice = noCost ? null : parseFloat(String(body.averageBuyPrice));
    const brokerageFee = body.brokerageFee ? parseFloat(String(body.brokerageFee)) : 0;

    if (isNaN(quantity) || (averageBuyPrice !== null && isNaN(averageBuyPrice))) {
      return NextResponse.json({ ok: false, error: 'quantity and averageBuyPrice must be valid numbers' }, { status: 400 });
    }
    if (quantity <= 0) {
      return NextResponse.json({ ok: false, error: 'quantity must be greater than 0' }, { status: 400 });
    }
    if (averageBuyPrice !== null && averageBuyPrice <= 0) {
      return NextResponse.json({ ok: false, error: 'averageBuyPrice must be greater than 0' }, { status: 400 });
    }

    const typed = String(body.symbol).toUpperCase().trim();
    if (!typed) {
      return NextResponse.json({ ok: false, error: 'symbol cannot be empty' }, { status: 400 });
    }

    // Ensure ticker exists in the system universe (auto-registers if valid, returns error if not)
    const tickerResult = await ensureTickerExists(typed);
    if (!tickerResult.ok) {
      return NextResponse.json({ ok: false, error: tickerResult.error || 'Failed to register stock ticker.' }, { status: 400 });
    }
    const symbol = tickerResult.symbol;

    const { data, error } = await supabase
      .from('portfolio_positions')
      .insert([
        {
          user_id: user.id,
          symbol,
          quantity,
          average_buy_price: averageBuyPrice,
          brokerage_fee: brokerageFee,
          purchase_date: body.purchaseDate || null,
          notes: body.notes || null,
          is_active: true,
        },
      ])
      .select()
      .single();

    if (error) {
      let friendlyError = saveRefused(error, 'portfolio.add', 'Lyra could not save this holding, so check your portfolio before you try again.');
      if (error.message?.includes('unique') || error.code === '23505') {
        friendlyError = `This holding was not saved, because Lyra already has ${symbol} saved at this price on this day, perhaps one you removed.`;
      } else if (error.message?.includes('foreign key') || error.code === '23503') {
        friendlyError = `Lyra could not add ${symbol} to its list of stocks, so this holding was not saved.`;
      }
      return NextResponse.json({ ok: false, error: friendlyError }, { status: 400 });
    }

    if (body.source === 'chat' && data?.id) {
      await recordConfirmedAdd(supabase, user.id, { kind: 'add_portfolio', symbol, targetId: data.id, quantity, price: averageBuyPrice });
    }
    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 });
  }
}

/**
 * GET /api/portfolio - the tickers the signed-in person holds now (one entry per ticker, however many
 * lots). Setup reads it to say beside a typed ticker that it is already held and will be left alone.
 */
export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();

    const { data, error } = await supabase.from('portfolio_positions').select('symbol').eq('user_id', user.id).eq('is_active', true);
    if (error) return NextResponse.json({ ok: false, error: 'Could not read your portfolio.' }, { status: 500 });
    const held = Array.from(new Set((data ?? []).map((row) => String((row as { symbol: unknown }).symbol))));
    return NextResponse.json({ ok: true, held });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 });
  }
}

/**
 * True when the database has no add_holdings_if_absent (migration 098 not applied): PostgREST says
 * PGRST202 when the function is not in its schema cache, Postgres says 42883 (undefined function).
 */
function isMissingFunction(error: { code?: string | null; message?: string | null }): boolean {
  return error.code === 'PGRST202' || error.code === '42883';
}

/**
 * PUT /api/portfolio - add a list of holdings to the user's book. Used by setup.
 *
 * It only adds. A listed ticker the book already holds is left exactly as it is, every lot of it,
 * and is named back in `alreadyHeld`; a holding is changed in Portfolio, never from setup. Every
 * holding that is not in the list stays as it was, and an empty list changes nothing.
 * (Until v0.182.76 this replaced the whole book: running setup again with one holding typed switched
 * every other holding off, board row 494. It then replaced the listed ticker's rows, which still
 * lost the cost basis of a second lot of that ticker.)
 *   1. Resolve every symbol and build the new rows; if none can be saved, change nothing.
 *   2. One call to add_holdings_if_absent (migration 098): under a per-account lock it reads which
 *      listed tickers are already held (an ACTIVE row) and inserts only the others, so two runs at
 *      once cannot both add a ticker. Until 098 is applied it falls back to a read then an insert,
 *      with a logged warning. Nothing is ever switched off, so there is nothing to roll back.
 * Holdings with quantity <= 0, or a typed price that is not above 0, are skipped (not rejected) so
 * that a partial save never silently drops the whole batch. No price at all saves the holding with no cost.
 */
export async function PUT(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();

    const sent = await readSave<ReplacePortfolioRequest>(request, BOOK_SAVE_BYTES);
    if (sent.refusal) return sent.refusal;
    const body = sent.body;

    if (!Array.isArray(body.holdings)) {
      return NextResponse.json({ ok: false, error: 'Missing required field: holdings (array)' }, { status: 400 });
    }

    // Step 0: resolve tickers and build the new rows BEFORE touching the existing book.
    const distinctSymbols = Array.from(
      new Set(
        body.holdings
          .map((h) => String(h.symbol ?? '').toUpperCase().trim())
          .filter(Boolean)
      )
    );

    const resolvedSymbols = new Map<string, string>();
    const skipped: string[] = [];

    for (const sym of distinctSymbols) {
      const res = await ensureTickerExists(sym);
      if (res.ok) {
        resolvedSymbols.set(sym, res.symbol);
      } else {
        skipped.push(sym);
      }
    }

    const rows = body.holdings
      .map((h) => {
        const typed = String(h.symbol ?? '').toUpperCase().trim();
        const symbol = resolvedSymbols.get(typed);
        const quantity = parseFloat(String(h.quantity ?? 0));
        // No cost saved: a price that is null, empty or left out. The row is kept with no cost (shown
        // as "No cost saved"), the same rule as POST. A typed price must still be a number above zero:
        // 0 is a free position and a word is a typo, so those rows are skipped and named.
        const noCost = h.averageBuyPrice === undefined || h.averageBuyPrice === null || String(h.averageBuyPrice).trim() === '';
        const averageBuyPrice = noCost ? null : parseFloat(String(h.averageBuyPrice));
        if (!symbol || !(quantity > 0) || (averageBuyPrice !== null && !(averageBuyPrice > 0))) {
          if (typed && !skipped.includes(typed)) skipped.push(typed);
          return null;
        }
        const brokerageFee = h.brokerageFee !== undefined ? parseFloat(String(h.brokerageFee)) : 0;
        return {
          typed,
          row: {
            user_id: user.id,
            symbol,
            quantity,
            average_buy_price: averageBuyPrice,
            brokerage_fee: Number.isFinite(brokerageFee) && brokerageFee > 0 ? brokerageFee : 0,
            purchase_date: h.purchaseDate || null,
            notes: h.notes || null,
            is_active: true,
          },
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    if (rows.length === 0 && body.holdings.length > 0) {
      return NextResponse.json(
        { ok: false, skipped, error: `None of these holdings could be saved (${skipped.join(', ')}). Your portfolio was not changed.` },
        { status: 400 },
      );
    }

    // Nothing to save: the book stays as it is.
    if (rows.length === 0) {
      return NextResponse.json({ ok: true, inserted: 0, skipped, added: [], alreadyHeld: [] });
    }

    // Named as they were typed, so the caller can match them to what it sent.
    const typedFor = (symbols: Iterable<string>) => {
      const wanted = new Set(symbols);
      return Array.from(new Set(rows.filter(({ row }) => wanted.has(row.symbol)).map(({ typed }) => typed)));
    };

    // Step 1 (migration 098): the check and the insert in ONE database call, under a per-account
    // lock, so two setup runs at the same moment cannot both add the same ticker. The function runs
    // as the signed-in user (row-level security applies) and only ever for auth.uid().
    const { data: result, error: rpcError } = await supabase.rpc('add_holdings_if_absent', {
      p_holdings: rows.map(({ row }) => ({
        symbol: row.symbol,
        quantity: row.quantity,
        average_buy_price: row.average_buy_price,
        brokerage_fee: row.brokerage_fee,
        purchase_date: row.purchase_date,
        notes: row.notes,
      })),
    });
    if (!rpcError) {
      const answer = (result ?? {}) as { added?: unknown; already_held?: unknown; inserted?: unknown };
      const asList = (value: unknown) => (Array.isArray(value) ? value.map(String) : []);
      return NextResponse.json({
        ok: true,
        inserted: typeof answer.inserted === 'number' ? answer.inserted : 0,
        skipped,
        added: typedFor(asList(answer.added)),
        alreadyHeld: typedFor(asList(answer.already_held)),
      });
    }
    if (!isMissingFunction(rpcError)) {
      return NextResponse.json(
        { ok: false, error: saveRefused(rpcError, 'portfolio.put', NOT_SAVED) },
        { status: 400 },
      );
    }
    // The function is not installed yet (098 not applied): the old read-then-insert, which two runs
    // at the same moment can both pass. Logged so the gap is visible until the migration lands.
    console.warn(
      JSON.stringify({ at: 'portfolio.put', event: 'add_holdings_if_absent_missing', fallback: 'read_then_insert', code: rpcError.code ?? null }),
    );

    // Fallback step 1: which of the listed tickers the book already holds. Those are left alone, every lot.
    const listed = Array.from(new Set(rows.map(({ row }) => row.symbol)));
    const { data: activeRows, error: readError } = await supabase
      .from('portfolio_positions')
      .select('symbol')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .in('symbol', listed);
    if (readError) {
      return NextResponse.json(
        { ok: false, error: saveRefused(readError, 'portfolio.put.read', 'Could not read your portfolio, so nothing was changed.') },
        { status: 400 },
      );
    }
    const held = new Set((activeRows ?? []).map((r) => String((r as { symbol: unknown }).symbol)));
    const fresh = rows.filter(({ row }) => !held.has(row.symbol));
    const alreadyHeld = typedFor(held);
    const added = typedFor(fresh.map(({ row }) => row.symbol));

    if (fresh.length === 0) {
      return NextResponse.json({ ok: true, inserted: 0, skipped, added, alreadyHeld });
    }

    // Fallback step 2: insert the new ones. Nothing was switched off, so a failure leaves the book as it was.
    const { data, error: insertError } = await supabase.from('portfolio_positions').insert(fresh.map(({ row }) => row)).select();
    if (insertError) {
      return NextResponse.json(
        { ok: false, error: saveRefused(insertError, 'portfolio.put', NOT_SAVED) },
        { status: 400 },
      );
    }

    return NextResponse.json({ ok: true, inserted: data?.length ?? 0, skipped, added, alreadyHeld });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();

    const body = (await request.json()) as DeletePortfolioRequest;
    if (!body.id) {
      return NextResponse.json({ ok: false, error: 'Missing required field: id' }, { status: 400 });
    }

    // RLS limits this to the user's own rows; the explicit user_id filter is belt-and-braces.
    const { error } = await supabase
      .from('portfolio_positions')
      .update({ is_active: false })
      .eq('id', body.id)
      .eq('user_id', user.id);

    if (error) {
      return NextResponse.json({ ok: false, error: saveRefused(error, 'portfolio.remove', 'Lyra could not remove this holding, try again.') }, { status: 400 });
    }

    if (body.source === 'chat') await markConfirmedAddUndone(supabase, user.id, 'add_portfolio', body.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 });
  }
}
