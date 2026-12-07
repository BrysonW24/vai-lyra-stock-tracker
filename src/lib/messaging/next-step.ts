/**
 * What a reader did next: a trade they logged within a day of a message Lyra sent them. Counted once
 * per message, in the ledger's closed lists - never who, what or how much. A count of what followed,
 * not proof the message caused it.
 *
 * Only messages the account router delivered are seen, and only trades logged in Lyra.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { upstashRedis, type RedisCommand } from '@/lib/circle/store';
import { record, typeForNotification, type Channel } from '@/lib/messaging/ledger';

const WINDOW_MS = 24 * 3_600_000;
const CHANNEL_OF: Record<string, Channel> = { push: 'app', telegram: 'telegram', slack: 'slack', whatsapp: 'whatsapp' };

/** Call after a trade is logged, with the reader's own session. It never throws: counting must not fail a trade. */
export async function countTradeAfterMessage(client: SupabaseClient, userId: string, redis: RedisCommand = upstashRedis, nowMs: number = Date.now()): Promise<boolean> {
  try {
    const { data: sent } = await client
      .from('notification_deliveries')
      .select('id, channel, event_id')
      .eq('user_id', userId)
      .eq('status', 'sent')
      .gte('delivered_at', new Date(nowMs - WINDOW_MS).toISOString())
      .order('delivered_at', { ascending: false })
      .limit(5);
    // The latest message that is one the ledger counts gets the trade; a test message does not.
    for (const row of (sent ?? []) as Array<{ id: string; channel: string; event_id: string }>) {
      const channel = CHANNEL_OF[row.channel];
      if (!channel) continue;
      const { data: event } = await client.from('notification_events').select('type').eq('id', row.event_id).eq('user_id', userId).maybeSingle();
      const type = event ? typeForNotification(String((event as { type: unknown }).type)) : null;
      if (!type) continue;
      // The delivery's own id, kept two days, so a second trade does not count the same message again.
      if (!(await redis(['SET', `lyra:msg:once:traded:${row.id}`, 1, 'NX', 'EX', 172_800]))) return false;
      return record({ type, channel, metric: 'traded_after' }, 1, redis, nowMs);
    }
    return false;
  } catch {
    return false;
  }
}
