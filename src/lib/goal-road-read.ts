import 'server-only';
import type { GoalPlan } from '@/lib/goal';
import { GOAL_COLUMNS, planFromRow, type SavedGoal } from '@/lib/goal-input';
import { goalRoad, type GoalRoad } from '@/lib/goal-road';
import { localDayIso } from '@/lib/local-day';
import { readUsMarketHistory } from '@/lib/market/us-market-history';
import { readUsPrices } from '@/lib/market/us-prices';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * `none` is a signed-in reader with no plan saved. `signed_out` has nowhere to keep one. `unread` is a failure, or
 * a database without migration 132: never "no goal yet".
 */
export type SavedGoalRead = { state: 'saved'; goal: SavedGoal } | { state: 'none' | 'signed_out' | 'unread' };

/** The signed-in reader's saved goal, on their own session, so row access holds it to their own row. */
export async function readSavedGoal(): Promise<SavedGoalRead> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return { state: 'signed_out' };
    const { data: auth, error: authError } = await supabase.auth.getUser();
    // A sign-in service that can't be reached is not a signed-out reader.
    if (authError?.name === 'AuthRetryableFetchError') return { state: 'unread' };
    if (!auth.user) return { state: 'signed_out' };
    const { data, error } = await supabase.from('account_goals').select(GOAL_COLUMNS).eq('user_id', auth.user.id).maybeSingle();
    if (error) return { state: 'unread' };
    if (!data) return { state: 'none' };
    const goal = planFromRow(data);
    return goal ? { state: 'saved', goal } : { state: 'unread' };
  } catch {
    return { state: 'unread' };
  }
}

/** The road from what the reader has now, or null when the market history has never been read. */
export async function readGoalRoad(plan: GoalPlan, amountNow: number, { firstYears = false, now = new Date() } = {}): Promise<GoalRoad | null> {
  const [history, prices] = await Promise.all([readUsMarketHistory(), readUsPrices()]);
  return history ? goalRoad({ plan, amountNow, today: localDayIso(now), firstYears }, history, prices) : null;
}
