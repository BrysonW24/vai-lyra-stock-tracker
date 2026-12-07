/**
 * The circle's member records in Postgres (board row 102, migration 070). Redis is still written and
 * still decides who is in; this is the copy that CIRCLE_STORE=copy writes and postgres also reads. Nothing here
 * throws: a failed write says so, and the caller keeps using Redis for that member.
 */
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import type { CircleMember } from '@/lib/circle/store';

export interface CircleDb {
  save(member: CircleMember): Promise<boolean>;
  /** false when the delete did not go through. */
  remove(chatId: string): Promise<boolean>;
  /** null when the database could not be read. */
  read(chatIds: readonly string[]): Promise<Map<string, CircleMember> | null>;
}

interface Row {
  chat_id: string;
  name: string;
  role: CircleMember['role'];
  joined_at: string;
  topics: CircleMember['topics'];
  cap_tiers: NonNullable<CircleMember['capTiers']>;
  holdings: string[];
  muted: string[];
  read_morning: boolean;
  read_evening: boolean;
  paused: boolean;
  paused_by: 'blocked' | null;
}

const fromRow = (row: Row): CircleMember => ({
  chatId: row.chat_id,
  name: row.name,
  role: row.role,
  joinedAt: new Date(row.joined_at).toISOString(),
  topics: row.topics,
  capTiers: row.cap_tiers,
  holdings: row.holdings,
  muted: row.muted,
  reads: { morning: row.read_morning, evening: row.read_evening },
  paused: row.paused,
  pausedBy: row.paused_by,
});

const TIMEOUT_MS = 3000;

async function within<T>(work: PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([Promise.resolve(work), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS); })]);
  } finally {
    clearTimeout(timer);
  }
}

type Client = NonNullable<ReturnType<typeof createSupabaseAdminClient>>;

export function circleDb(client: Client | null = createSupabaseAdminClient()): CircleDb | null {
  if (!client) return null;
  const run = async (fn: string, args: Record<string, unknown>): Promise<boolean> => {
    try {
      const { error } = await within(client.rpc(fn, args));
      return !error;
    } catch {
      return false;
    }
  };
  return {
    save: (member) => run('save_circle_member', { p: member }),
    remove: (chatId) => run('remove_circle_member', { p_chat: chatId }),
    read: async (chatIds) => {
      try {
        const { data, error } = await within(client.from('circle_members').select('*').in('chat_id', [...chatIds]));
        return error ? null : new Map((data as Row[]).map((row) => [row.chat_id, fromRow(row)]));
      } catch {
        return null;
      }
    },
  };
}
