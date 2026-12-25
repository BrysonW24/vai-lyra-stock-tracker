import 'server-only';
import type { GoalPlan } from '@/lib/goal';
import { madeUpFor, type MadeUp } from '@/lib/goal-made-up';
import { goalRoad, type GoalRoad } from '@/lib/goal-road';
import { localDayIso } from '@/lib/local-day';
import { readUsMarketHistory } from '@/lib/market/us-market-history';
import { readUsPrices } from '@/lib/market/us-prices';
import { rateLimitShared } from '@/lib/ratelimit';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** The road from what the reader has now, or null when the market history has never been read. */
export async function readGoalRoad(plan: GoalPlan, amountNow: number, { firstYears = false, now = new Date() } = {}): Promise<GoalRoad | null> {
  const [history, prices] = await Promise.all([readUsMarketHistory(), readUsPrices()]);
  return history ? goalRoad({ plan, amountNow, today: localDayIso(now), firstYears }, history, prices) : null;
}

/** Far more looks than a person takes, and few enough that nobody can ask it over and over for finer figures. */
const LOOKS = { scope: 'goal_made_up', capacity: 30, windowMs: 600_000 };

/**
 * The made-up markets for the signed-in reader's goal. 'too_many' when they have asked too often, and null when the
 * market history has never been read. Only what is worked out leaves: its months may not be passed on.
 */
export async function readMadeUp(plan: GoalPlan, amountNow: number, yearlyFeePct: number, now = new Date()): Promise<MadeUp | 'too_many' | null> {
  const supabase = await createSupabaseServerClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!user) return null;
  if (!(await rateLimitShared(`user:${user.id}`, LOOKS)).allowed) return 'too_many';
  const [history, prices] = await Promise.all([readUsMarketHistory(), readUsPrices()]);
  return history ? madeUpFor({ plan, amountNow, today: localDayIso(now), yearlyFeePct }, history, prices) : null;
}
