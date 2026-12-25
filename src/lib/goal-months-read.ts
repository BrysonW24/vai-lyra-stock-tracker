import 'server-only';
import { DEPOSIT_COLUMNS, DEPOSIT_COLUMNS_WITH_AMOUNT, columnMissing, monthsFromRows, type DepositMonth } from '@/lib/goal-deposits';
import { createSupabaseServerClient } from '@/lib/supabase/server';

type Client = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

/** A reader's months, and whether a different amount can be kept yet (migration 146). */
export interface GoalMonths {
  months: DepositMonth[];
  differs: boolean;
}

/**
 * One account's months (account_deposits, migration 133), newest first, on the reader's own session so row access
 * holds them to their own rows. Read with the amount they gave; where that column is not there yet, read without
 * it, and `differs` says a different amount cannot be kept. `error` is the database's code when the read failed;
 * months that cannot be read are a failure too, never "no months".
 */
export async function selectGoalMonths(supabase: Client, userId: string): Promise<GoalMonths | { error: string | undefined }> {
  const rows = (columns: string) => supabase.from('account_deposits').select(columns).eq('user_id', userId).order('month', { ascending: false });
  let kept = await rows(DEPOSIT_COLUMNS_WITH_AMOUNT);
  const differs = !(kept.error && columnMissing(kept.error.code));
  if (!differs) kept = await rows(DEPOSIT_COLUMNS);
  if (kept.error) return { error: kept.error.code };
  const months = monthsFromRows(kept.data);
  return months ? { months, differs } : { error: undefined };
}

/** The signed-in reader's months. Null when they could not be read, signed out included: never "no months". */
export async function readGoalMonths(): Promise<GoalMonths | null> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return null;
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return null;
    const kept = await selectGoalMonths(supabase, auth.user.id);
    return 'error' in kept ? null : kept;
  } catch {
    return null;
  }
}
