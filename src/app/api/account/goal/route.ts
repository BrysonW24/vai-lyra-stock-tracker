import { GOAL_TARGET_ERROR, parseGoalTarget } from '@/lib/goal-target-amount';
import { GOAL_COLUMNS, GoalPlanInput, planFromRow, saveArgsFromPlan, type SavedGoal } from '@/lib/goal-input';
import { daysBetween } from '@/lib/goal';
import { NextRequest, NextResponse } from 'next/server';
import { saveRefused } from '@/lib/api/save-refused';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * The signed-in reader's goal as a plan (account_goals, migration 132): GET reads it, PUT saves it and
 * DELETE removes it. Every call runs under the reader's own session, so row access holds them to their
 * own row. A save or a removal is one database function, so the plan and the older Money goal figure
 * (goal_target_amount) change together or not at all: a failure means nothing was changed.
 *
 * `unavailable` means there is nowhere to keep a goal yet (no database, or the migration is not
 * applied). It is never the reader's failure, and never "no goal yet".
 */
const unavailable = () => NextResponse.json({ ok: false, unavailable: true });
const signIn = () => NextResponse.json({ ok: false, error: 'Sign in to set a goal.' }, { status: 401 });
const failed = () => NextResponse.json({ ok: false }, { status: 500 });
/** Postgres and PostgREST's ways of saying the table or the function is not there. */
const notApplied = (code: string | undefined) => code === '42P01' || code === 'PGRST205' || code === '42883' || code === 'PGRST202';

async function session() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { supabase: null, userId: null };
  const { data } = await supabase.auth.getUser();
  return { supabase, userId: data.user?.id ?? null };
}

export async function GET() {
  try {
    const { supabase, userId } = await session();
    if (!supabase) return unavailable();
    if (!userId) return signIn();

    const { data, error } = await supabase
      .from('account_goals')
      .select(GOAL_COLUMNS)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) return notApplied(error.code) ? unavailable() : failed();
    if (!data) return NextResponse.json({ ok: true, goal: null });
    // A row that cannot be read is a failure, never "no goal yet": the reader did set one.
    const goal = planFromRow(data);
    return goal ? NextResponse.json({ ok: true, goal }) : failed();
  } catch {
    return failed();
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { supabase, userId } = await session();
    if (!supabase) return unavailable();
    if (!userId) return signIn();

    const sent = GoalPlanInput.safeParse(await request.json().catch(() => null));
    if (!sent.success) return NextResponse.json({ ok: false, error: 'Enter a figure or a yearly rate, a later date if you want one, and amounts of zero or more.' }, { status: 400 });
    // The start day is the reader's own today. Their calendar is never more than a day from the server's (UTC).
    const fromToday = daysBetween(new Date().toISOString().slice(0, 10), sent.data.startDate);
    if (fromToday === null || Math.abs(fromToday) > 1) return NextResponse.json({ ok: false, error: 'A goal starts today.' }, { status: 400 });

    // The currency is the account's own, never the browser's word and never a guessed one.
    const account = await supabase.from('profiles').select('base_currency').eq('id', userId).maybeSingle();
    if (account.error) return failed();
    const saved: unknown = account.data?.base_currency;
    const currency = typeof saved === 'string' ? saved.toUpperCase() : '';
    if (!/^[A-Z]{3}$/.test(currency)) {
      return NextResponse.json({ ok: false, needs: 'currency', error: 'Choose your currency first, so the amounts have one.' }, { status: 409 });
    }

    const goal: SavedGoal = { ...sent.data, currency };
    const { error } = await supabase.rpc('save_account_goal', saveArgsFromPlan(goal));
    if (error) return notApplied(error.code) ? unavailable() : failed();
    return NextResponse.json({ ok: true, goal });
  } catch {
    return failed();
  }
}

export async function DELETE() {
  try {
    const { supabase, userId } = await session();
    if (!supabase) return unavailable();
    if (!userId) return signIn();

    const { error } = await supabase.rpc('clear_account_goal');
    if (error) return notApplied(error.code) ? unavailable() : failed();
    return NextResponse.json({ ok: true, goal: null });
  } catch {
    return failed();
  }
}

/**
 * Persist the user's OWN money goal (goal_target_amount on operator_profiles). RLS-enforced via the
 * cookie-aware server client, so a user can only ever write their own row. POST { targetAmount:
 * number | null } - a positive number sets the target, null clears it back to the milestone ladder.
 * The older door. Where migration 132 is applied the figure and any plan change together (a plan
 * follows the figure; clearing the figure ends a dollar goal). Until then it writes the figure alone,
 * exactly as before.
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ ok: false, demo: true, error: 'Supabase not configured - sign-in required to save a target.' }, { status: 200 });
    }

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return NextResponse.json({ ok: false, error: 'Sign in to set your goal target.' }, { status: 401 });

    const body: unknown = await request.json().catch(() => undefined);
    const amount = body && typeof body === 'object' && Object.hasOwn(body, 'targetAmount')
      ? (body as { targetAmount: unknown }).targetAmount
      : undefined;
    const target = amount === null ? null : typeof amount === 'number' ? parseGoalTarget(String(amount)) : undefined;
    if (target === undefined) {
      return NextResponse.json({ ok: false, error: GOAL_TARGET_ERROR }, { status: 400 });
    }

    const together = await supabase.rpc('set_goal_figure', { p_amount: target });
    // The account's currency has changed since the goal was set, so its other amounts are in the old one.
    if (together.error?.code === '22023') {
      return NextResponse.json({ ok: false, error: 'Your goal was set in another currency, so remove it first and then set the new figure.' }, { status: 409 });
    }
    if (together.error && !notApplied(together.error.code)) return NextResponse.json({ ok: false, error: 'Could not save your target.' }, { status: 500 });
    if (together.error) {
      const { error } = await supabase
        .from('operator_profiles')
        .upsert({ user_id: user.id, goal_target_amount: target }, { onConflict: 'user_id' });
      if (error) return NextResponse.json({ ok: false, error: saveRefused(error, 'account.goal', 'Could not save your target.') }, { status: 500 });
    }

    return NextResponse.json({ ok: true, targetAmount: target });
  } catch {
    return NextResponse.json({ ok: false, error: 'Could not save your target.' }, { status: 500 });
  }
}
