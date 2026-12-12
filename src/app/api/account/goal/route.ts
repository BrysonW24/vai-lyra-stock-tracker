import { GOAL_TARGET_ERROR, parseGoalTarget } from '@/lib/goal-target-amount';
import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Persist the user's OWN money goal (goal_target_amount on operator_profiles). RLS-enforced via the
 * cookie-aware server client, so a user can only ever write their own row. POST { targetAmount:
 * number | null } - a positive number sets the target, null clears it back to the milestone ladder.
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

    const { error } = await supabase
      .from('operator_profiles')
      .upsert({ user_id: user.id, goal_target_amount: target }, { onConflict: 'user_id' });
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

    return NextResponse.json({ ok: true, targetAmount: target });
  } catch {
    return NextResponse.json({ ok: false, error: 'Could not save your target.' }, { status: 500 });
  }
}
