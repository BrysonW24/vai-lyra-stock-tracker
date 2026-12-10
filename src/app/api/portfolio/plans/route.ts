import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isBlank, normalisePlan } from '@/lib/holding-plans';

/**
 * A signed-in person's holding plans. Uses the cookie-aware client, so row-level security limits
 * every read and write to their own rows. `account: false` tells the screen to keep the plan on the
 * device: no database, signed out, or the holding_plans table (migration 067) not applied yet.
 * Any other database failure is an error - never a quiet "saved".
 */

const MISSING_TABLE = new Set(['PGRST205', '42P01']);

async function session() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { supabase: null, owner: null };
  const { data } = await supabase.auth.getUser();
  return { supabase, owner: data.user?.id ?? null };
}

const onDevice = (owner: string | null) => NextResponse.json({ ok: true, account: false, owner, plans: [] });
const failed = (owner: string | null, error: string) => NextResponse.json({ ok: false, owner, error }, { status: 500 });

export async function GET() {
  const { supabase, owner } = await session();
  if (!supabase || !owner) return onDevice(owner);
  const { data, error } = await supabase.from('holding_plans').select('symbol,reason,level,review_date').eq('user_id', owner);
  if (error) return MISSING_TABLE.has(error.code) ? onDevice(owner) : failed(owner, 'Could not load your saved plans.');
  const plans = (data ?? []).map((row) => normalisePlan({ symbol: row.symbol, reason: row.reason, level: row.level, reviewDate: row.review_date }));
  // No level_set_at column yet, and updated_at moves on any save of the reason or review date. A level
  // with no set day is checked against share splits, never shown as set on a day it was not.
  return NextResponse.json({ ok: true, account: true, owner, plans: plans.filter(Boolean) });
}

/** Save one plan. A blank plan removes the row. */
export async function PUT(request: NextRequest) {
  const plan = normalisePlan(await request.json().catch(() => null));
  if (!plan) return NextResponse.json({ ok: false, error: 'A valid symbol is required.' }, { status: 400 });
  const { supabase, owner } = await session();
  if (!supabase || !owner) return onDevice(owner);
  const { error } = isBlank(plan)
    ? await supabase.from('holding_plans').delete().eq('user_id', owner).eq('symbol', plan.symbol)
    : await supabase.from('holding_plans').upsert(
        { user_id: owner, symbol: plan.symbol, reason: plan.reason, level: plan.level, review_date: plan.reviewDate, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,symbol' },
      );
  if (error) return MISSING_TABLE.has(error.code) ? onDevice(owner) : failed(owner, 'Could not save your plan. Try again.');
  return NextResponse.json({ ok: true, account: true, owner });
}
