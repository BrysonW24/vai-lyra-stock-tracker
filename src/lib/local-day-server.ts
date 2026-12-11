import 'server-only';
import { validTimezone } from '@/lib/timezone';

/** The zone a signed-in reader saved under notification settings; null for a signed-out reader or a failed read. */
export async function savedZone(): Promise<string | null> {
  try {
    const { createSupabaseServerClient } = await import('@/lib/supabase/server');
    const supabase = await createSupabaseServerClient();
    if (!supabase) return null;
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return null;
    const { data } = await supabase.from('user_alert_preferences').select('timezone').eq('user_id', auth.user.id).maybeSingle();
    return validTimezone((data as { timezone?: unknown } | null)?.timezone);
  } catch {
    return null;
  }
}
