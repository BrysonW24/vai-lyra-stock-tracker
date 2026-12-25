import { NextRequest, NextResponse } from 'next/server';
import { readJsonCapped, SETTINGS_SAVE_BYTES } from '@/lib/api/body';
import { tooLargeAnswer } from '@/lib/api/size-limit';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isBlank, normalisePlan } from '@/lib/holding-plans';

/**
 * A signed-in person's holding plans. Uses the cookie-aware client, so row-level security limits
 * every read and write to their own rows. `account: false` tells the screen to keep the plan on the
 * device: no database, signed out, or the holding_plans table (migration 067) not applied yet.
 * Any other database failure is an error - never a quiet "saved".
 */

const MISSING_TABLE = new Set(['PGRST205', '42P01']);
/** The column from migration 104 is not there yet (Postgres 42703, PostgREST PGRST204 / PGRST200-family). */
const NO_COLUMN = new Set(['42703', 'PGRST204']);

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
  // Migration 104 (the second level) may not be applied yet: read without it rather than lose every plan.
  const withTo = await supabase.from('holding_plans').select('symbol,reason,level,level_to,review_date').eq('user_id', owner);
  const read = withTo.error && NO_COLUMN.has(withTo.error.code)
    ? await supabase.from('holding_plans').select('symbol,reason,level,review_date').eq('user_id', owner)
    : withTo;
  const { error } = read;
  const data = (read.data ?? []) as Array<{ symbol: string; reason: string; level: number | null; level_to?: number | null; review_date: string | null }>;
  if (error) return MISSING_TABLE.has(error.code) ? onDevice(owner) : failed(owner, 'Could not load your saved plans.');
  const plans = data.map((row) => normalisePlan({ symbol: row.symbol, reason: row.reason, level: row.level, levelTo: row.level_to, reviewDate: row.review_date }));
  // No level_set_at column yet, and updated_at moves on any save of the reason or review date. A level
  // with no set day is checked against share splits, never shown as set on a day it was not.
  return NextResponse.json({ ok: true, account: true, owner, plans: plans.filter(Boolean) });
}

/** Save one plan. A blank plan removes the row. */
export async function PUT(request: NextRequest) {
  const { body, tooLarge } = await readJsonCapped<unknown>(request, SETTINGS_SAVE_BYTES);
  if (tooLarge) return tooLargeAnswer('That is too much to save at once, so nothing was saved.');
  const plan = normalisePlan(body ?? null);
  if (!plan) return NextResponse.json({ ok: false, error: 'A valid symbol is required.' }, { status: 400 });
  const { supabase, owner } = await session();
  if (!supabase || !owner) return onDevice(owner);
  const row = { user_id: owner, symbol: plan.symbol, reason: plan.reason, level: plan.level, review_date: plan.reviewDate, updated_at: new Date().toISOString() };
  const write = (withTo: boolean) =>
    withTo
      ? supabase.from('holding_plans').upsert({ ...row, level_to: plan.levelTo ?? null }, { onConflict: 'user_id,symbol' })
      : supabase.from('holding_plans').upsert(row, { onConflict: 'user_id,symbol' });
  let result = isBlank(plan) ? await supabase.from('holding_plans').delete().eq('user_id', owner).eq('symbol', plan.symbol) : await write(true);
  // Without migration 104 a plan with no second level still saves; one WITH a range is not silently cut to one level.
  if (!isBlank(plan) && result.error && NO_COLUMN.has(result.error.code) && !plan.levelTo) result = await write(false);
  const { error } = result;
  if (error) return MISSING_TABLE.has(error.code) ? onDevice(owner) : failed(owner, 'Could not save your plan. Try again.');
  return NextResponse.json({ ok: true, account: true, owner });
}
