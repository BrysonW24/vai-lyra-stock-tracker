import { validTimezone } from '@/lib/timezone';

/** Where "today" is read when a reader has saved no zone: the zone Lyra's schedules and calendar use. */
export const DEFAULT_DAY_ZONE = 'Australia/Sydney';

/**
 * The calendar day (YYYY-MM-DD) in a zone. `new Date().toISOString().slice(0, 10)` is the UTC day,
 * which for a Sydney reader is yesterday until 11:00 (10:00 in winter).
 */
export function localDayIso(now: Date, zone?: string | null): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: validTimezone(zone) ?? DEFAULT_DAY_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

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
