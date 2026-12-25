import 'server-only';
import { DEPOSIT_COLUMNS, monthsFromRows, type DepositMonth } from '@/lib/goal-deposits';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * The signed-in reader's months (account_deposits, migration 133), newest first, on their own session so row access
 * holds them to their own rows. Null when they could not be read, signed out included: never "no months".
 */
export async function readGoalMonths(): Promise<DepositMonth[] | null> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return null;
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return null;
    const { data, error } = await supabase.from('account_deposits').select(DEPOSIT_COLUMNS).eq('user_id', auth.user.id).order('month', { ascending: false });
    return error ? null : monthsFromRows(data);
  } catch {
    return null;
  }
}
