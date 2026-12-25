/**
 * Whether Your goal shows the way to the goal messages: only to an account they go to, and only once one is kept.
 * SERVER-ONLY. The reader's own messages are looked for first, under row-level security, so for everyone else this is
 * one small read. Anything that cannot be read is no.
 */
import { CircleStore } from '@/lib/circle/store';
import { rows } from '@/lib/circle/read-sources';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { createSupabaseServerClient, createSupabaseServiceClient } from '@/lib/supabase/server';
import { getsGoalMessages } from './owner';

export async function hasGoalMessages(): Promise<boolean> {
  try {
    const client = await createSupabaseServerClient();
    const user = client ? (await client.auth.getUser()).data.user : null;
    if (!client || !user) return false;
    const own: SupabaseLike = client;
    const kept = await rows<{ id: string }>(own.from('notification_events').select('id').eq('user_id', user.id).eq('type', 'goal_message').limit(1));
    return kept.length > 0 && (await getsGoalMessages({ client: createSupabaseServiceClient(), ownerIds: () => new CircleStore().ownerIds() }, user.id));
  } catch {
    return false;
  }
}
