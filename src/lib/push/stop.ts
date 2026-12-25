import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Stops an account's alerts to one browser, or to all of them when no endpoint is named. With none left, the account's
 * own switch goes off too. Runs as the signed-in person, on the server or in the browser.
 */
export async function stopAlertsTo(supabase: SupabaseClient, userId: string, endpoint?: string): Promise<{ error: string | null; otherDevices: boolean }> {
  const now = new Date().toISOString();
  let query = supabase
    .from('push_subscriptions')
    .update({ is_active: false, disabled_at: now, disabled_reason: 'user unsubscribed', updated_at: now })
    .eq('user_id', userId);
  if (endpoint) query = query.eq('endpoint', endpoint);

  const { error } = await query;
  if (error) return { error: error.message || 'Failed to disable push subscription.', otherDevices: false };

  // Turning off "This phone" must not silence a reader's other devices.
  const remaining = endpoint
    ? await supabase.from('push_subscriptions').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('is_active', true)
    : { count: 0, error: null };
  if (!remaining.error && remaining.count === 0) {
    await supabase.from('user_alert_preferences').upsert({ user_id: userId, push_enabled: false, updated_at: now }, { onConflict: 'user_id' });
  }
  return { error: null, otherDevices: (remaining.count ?? 0) > 0 };
}
