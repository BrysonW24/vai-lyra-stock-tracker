import 'server-only';
import { DEPOSIT_COLUMNS, DEPOSIT_COLUMNS_WITH_AMOUNT, DEPOSIT_COLUMNS_WITH_PATH, columnMissing, monthsFromRows, type DepositMonth } from '@/lib/goal-deposits';
import { createSupabaseServerClient } from '@/lib/supabase/server';

type Client = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

/** A reader's months, and what can be kept with them yet. */
export interface GoalMonths {
  months: DepositMonth[];
  /** A different amount can be kept (migration 146). */
  differs: boolean;
  /** Where a path started before can be kept (migration 148), so a path can start again. */
  keeps: boolean;
}

/** The columns to read, newest first. Where a later migration is not applied yet the read steps back to the one before. */
const READS = [
  { columns: DEPOSIT_COLUMNS_WITH_PATH, differs: true, keeps: true },
  { columns: DEPOSIT_COLUMNS_WITH_AMOUNT, differs: true, keeps: false },
  { columns: DEPOSIT_COLUMNS, differs: false, keeps: false },
] as const;

/**
 * One account's months (account_deposits, migration 133), newest first, on the reader's own session so row access
 * holds them to their own rows. Read with every column there is; `differs` and `keeps` say which were there.
 * `error` is the database's code when the read failed; months that cannot be read are a failure too, never "no months".
 */
export async function selectGoalMonths(supabase: Client, userId: string): Promise<GoalMonths | { error: string | undefined }> {
  for (const { columns, differs, keeps } of READS) {
    const kept = await supabase.from('account_deposits').select(columns).eq('user_id', userId).order('month', { ascending: false });
    if (kept.error && columnMissing(kept.error.code) && columns !== DEPOSIT_COLUMNS) continue;
    if (kept.error) return { error: kept.error.code };
    const months = monthsFromRows(kept.data);
    return months ? { months, differs, keeps } : { error: undefined };
  }
  return { error: undefined };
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
