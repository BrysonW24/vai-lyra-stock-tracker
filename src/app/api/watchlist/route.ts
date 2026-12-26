import { NextRequest, NextResponse } from 'next/server';
import { readSave, SETTINGS_SAVE_BYTES } from '@/lib/api/body';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ensureTickerExists } from '@/lib/supabase/ticker';
import { stateAtAdd } from '@/lib/twin/state-at-add';
import { resolveTargetSignalScore, watchNumber, watchPrice } from '@/lib/watchlist-rule';
import { DEFAULT_WATCHLIST_ALERT_PCTS } from '@/lib/onboarding';
import { markConfirmedAddUndone, recordConfirmedAdd } from '@/lib/changes/server';

/**
 * Watchlist write API. Uses the cookie-aware (RLS-enforced) Supabase client and the
 * signed-in user - NOT the service role - so a user can only write/delete their own
 * rows. Every insert is stamped with user_id = auth.uid(). Demo response when Supabase
 * isn't configured.
 */

interface AddWatchlistRequest {
  symbol: string;
  targetPrice?: number | string;
  targetSignalScore?: number | string;
  rsiMin?: number | string;
  rsiMax?: number | string;
  requireMacdHistogramRising?: boolean;
  requireVolumeRatio?: number | string;
  referencePrice?: number | string;
  movementAlertPcts?: number[];
  notes?: string;
  /** 'chat' when an Ask confirm card sent it, so Changes Lyra made can list it (and its undo). */
  source?: string;
}

interface EditWatchlistRequest {
  id: string;
  targetPrice?: number | string;
  targetSignalScore?: number | string;
  notes?: string;
  /** Ask's price alert card and its undo: change the price level alone, and leave the score and note. */
  levelOnly?: boolean;
  /** With levelOnly: change it only while the level is still this (null: no level), so an undo never overwrites a later edit. */
  whileLevel?: number | null;
}

interface DeleteWatchlistRequest {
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

/** A database or runtime message is for the log, never for the reader. */
const plain = (sentence: string, detail: unknown) => {
  console.error('api/watchlist', detail);
  return sentence;
};

const unauthenticated = () =>
  NextResponse.json({ ok: false, error: 'Sign in to save your watchlist.' }, { status: 401 });

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();

    const sent = await readSave<AddWatchlistRequest>(request, SETTINGS_SAVE_BYTES);
    if (sent.refusal) return sent.refusal;
    const body = sent.body;

    if (!body.symbol) {
      return NextResponse.json({ ok: false, error: 'Missing required field: symbol' }, { status: 400 });
    }

    const typed = String(body.symbol).toUpperCase().trim();
    if (!typed) {
      return NextResponse.json({ ok: false, error: 'symbol cannot be empty' }, { status: 400 });
    }

    // Plain numbers only, and the answer names the field: see watchNumber in watchlist-rule.ts. `refused` says that
    // sending the same thing again cannot work, unlike a read or a write that only failed.
    const refuse = (error: string) => NextResponse.json({ ok: false, error, refused: true }, { status: 400 });
    const price = watchPrice(body.targetPrice, 'The alert price');
    if ('error' in price) return refuse(price.error);
    const low = body.rsiMin === undefined ? { value: 0 } : watchNumber(body.rsiMin, 'The lowest RSI', { min: 0, max: 100 });
    if ('error' in low) return refuse(low.error);
    const high = body.rsiMax === undefined ? { value: 100 } : watchNumber(body.rsiMax, 'The highest RSI', { min: 0, max: 100 });
    if ('error' in high) return refuse(high.error);
    const volume = body.requireVolumeRatio === undefined ? { value: 0 } : watchNumber(body.requireVolumeRatio, 'The volume ratio', { min: 0 });
    if ('error' in volume) return refuse(volume.error);
    const reference = watchPrice(body.referencePrice, 'The reference price');
    if ('error' in reference) return refuse(reference.error);
    const targetPrice = price.value;
    const rsiMin = low.value;
    const rsiMax = high.value;
    const requireVolumeRatio = volume.value;
    const referencePrice = reference.value;
    const movementAlertPcts = Array.isArray(body.movementAlertPcts)
      ? Array.from(new Set(body.movementAlertPcts.map((value) => Math.trunc(Number(value))).filter((value) => value !== 0 && Math.abs(value) <= 100))).sort((a, b) => a - b)
      : DEFAULT_WATCHLIST_ALERT_PCTS;

    const resolvedScore = resolveTargetSignalScore(body.targetSignalScore);
    if ('error' in resolvedScore) {
      return refuse(resolvedScore.error);
    }
    const targetSignalScore = resolvedScore.value;
    if (rsiMin >= rsiMax) {
      return NextResponse.json({ ok: false, error: 'The lowest RSI must be below the highest RSI.' }, { status: 400 });
    }
    // Ensure ticker exists in the system universe (auto-registers if valid, returns error if not)
    const tickerResult = await ensureTickerExists(typed);
    if (!tickerResult.ok) {
      return NextResponse.json({ ok: false, error: tickerResult.error || 'Failed to register stock ticker.', ...(tickerResult.refused ? { refused: true } : {}) }, { status: 400 });
    }
    const symbol = tickerResult.symbol;

    // Freeze "the state a name was in when you added it" for the trading twin (migration 034).
    // Best-effort: a miss leaves the columns null, which the twin model tolerates.
    const snapshot = await stateAtAdd(symbol);

    const values = {
      target_price: targetPrice,
      target_signal_score: targetSignalScore,
      rsi_min: rsiMin,
      rsi_max: rsiMax,
      require_macd_histogram_rising: body.requireMacdHistogramRising === true,
      require_volume_ratio: requireVolumeRatio,
      reference_price: referencePrice,
      movement_alert_pcts: movementAlertPcts,
      notes: body.notes || null,
      is_active: true,
      signal_score_at_add: snapshot.signalScore,
      lifecycle_stage_at_add: snapshot.lifecycleStage,
      backing_strength_at_add: snapshot.backingStrength,
    };
    let { data, error } = await supabase
      .from('watchlist_items')
      .insert([{ user_id: user.id, symbol, ...values }])
      .select()
      .single();

    // Remove only switches a row off, and (user_id, symbol) stays unique: adding the name again
    // switches that row back on as a new add.
    if (error?.code === '23505') {
      const now = new Date().toISOString();
      const again = await supabase
        .from('watchlist_items')
        .update({ ...values, alert_enabled: true, created_at: now, updated_at: now, target_price_set_at: targetPrice === null ? null : now })
        .eq('user_id', user.id)
        .eq('symbol', symbol)
        .eq('is_active', false)
        .select()
        .maybeSingle();
      if (again.error) error = again.error;
      else if (again.data) {
        data = again.data;
        error = null;
        // Steps the old reference price was already past do not carry over. Its own write, so a
        // database without the column (migration 113) still takes the add.
        await supabase.from('watchlist_items').update({ move_steps_already_past: null }).eq('id', again.data.id).eq('user_id', user.id);
      }
    }

    if (error) {
      let friendlyError: string;
      if (error.message?.includes('unique') || error.code === '23505') {
        friendlyError = `Ticker "${symbol}" is already in your watchlist. Nothing was changed: your earlier rule is kept. Remove it first to set a new one.`;
      } else if (error.message?.includes('foreign key') || error.code === '23503') {
        friendlyError = `Ticker "${symbol}" is not supported or could not be initialised.`;
      } else {
        friendlyError = plain('Could not add that name, try again.', error);
      }
      return NextResponse.json({ ok: false, error: friendlyError }, { status: 400 });
    }

    if (body.source === 'chat' && data?.id) await recordConfirmedAdd(supabase, user.id, { kind: 'add_watchlist', symbol, targetId: data.id });
    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return NextResponse.json({ ok: false, error: plain('Something went wrong, try again.', err) }, { status: 500 });
  }
}

/** Change a watched name's level, score or note. Nothing else on the row is touched. */
// A left-out field resets (score to the default, note and level cleared): the form always sends all three.
// levelOnly is the exception: it changes the price level and nothing else.
export async function PATCH(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();

    const body = (await request.json()) as EditWatchlistRequest;
    if (!body.id) {
      return NextResponse.json({ ok: false, error: 'Missing required field: id' }, { status: 400 });
    }
    // An empty box clears the price level.
    const price = watchPrice(body.targetPrice, 'The alert price');
    if ('error' in price) {
      return NextResponse.json({ ok: false, error: price.error }, { status: 400 });
    }
    const targetPrice = price.value;
    const resolvedScore = resolveTargetSignalScore(body.targetSignalScore);
    if ('error' in resolvedScore) {
      return NextResponse.json({ ok: false, error: resolvedScore.error }, { status: 400 });
    }

    const updated_at = new Date().toISOString();
    const levelOnly = body.levelOnly === true;
    let change = supabase
      .from('watchlist_items')
      .update(levelOnly ? { target_price: targetPrice, updated_at } : { target_price: targetPrice, target_signal_score: resolvedScore.value, notes: body.notes || null, updated_at })
      .eq('id', body.id)
      .eq('user_id', user.id)
      .eq('is_active', true);
    if (levelOnly && body.whileLevel !== undefined) change = body.whileLevel === null ? change.is('target_price', null) : change.eq('target_price', body.whileLevel);
    const { data, error } = await change.select().maybeSingle();

    if (error) {
      return NextResponse.json({ ok: false, error: plain('Could not save that change, try again.', error) }, { status: 400 });
    }
    if (!data) {
      const gone = levelOnly && body.whileLevel !== undefined ? 'That level has changed since, or the name was removed, so it was left alone.' : 'That name is no longer on your watchlist.';
      return NextResponse.json({ ok: false, error: gone }, { status: 404 });
    }
    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return NextResponse.json({ ok: false, error: plain('Something went wrong, try again.', err) }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();

    const body = (await request.json()) as DeleteWatchlistRequest;
    if (!body.id) {
      return NextResponse.json({ ok: false, error: 'Missing required field: id' }, { status: 400 });
    }

    const { error } = await supabase
      .from('watchlist_items')
      .update({ is_active: false })
      .eq('id', body.id)
      .eq('user_id', user.id);

    if (error) {
      return NextResponse.json({ ok: false, error: plain('Could not remove that name, try again.', error) }, { status: 400 });
    }

    if (body.source === 'chat') await markConfirmedAddUndone(supabase, user.id, 'add_watchlist', body.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ ok: false, error: plain('Something went wrong, try again.', err) }, { status: 500 });
  }
}
