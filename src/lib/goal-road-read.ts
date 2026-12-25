import 'server-only';
import type { GoalPlan } from '@/lib/goal';
import { goalRoad, type GoalRoad } from '@/lib/goal-road';
import { localDayIso } from '@/lib/local-day';
import { readUsMarketHistory } from '@/lib/market/us-market-history';
import { readUsPrices } from '@/lib/market/us-prices';

/** The road from what the reader has now, or null when the market history has never been read. */
export async function readGoalRoad(plan: GoalPlan, amountNow: number, { firstYears = false, now = new Date() } = {}): Promise<GoalRoad | null> {
  const [history, prices] = await Promise.all([readUsMarketHistory(), readUsPrices()]);
  return history ? goalRoad({ plan, amountNow, today: localDayIso(now), firstYears }, history, prices) : null;
}
