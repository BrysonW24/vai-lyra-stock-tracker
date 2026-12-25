/**
 * The database's copy of each published market read (migration 147, `published_reads`).
 *
 * The published read lives in the shared store (store.ts). When that store does not answer, a server
 * that has loaded no read yet had nothing to show (25 Dec 2026). The publish route writes each read
 * here as well, and the page reads the newest row only when the store fails (last-read.ts).
 *
 * The copy never decides a publish and never fails one: a refused write (the table not applied yet,
 * the database away) is logged and the publish carries on. A row is the read as everyone sees it,
 * with nothing personal in it. Server only: the table has no policy, so only the service role reads it.
 */
import { z } from 'zod';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { createSupabaseServiceClient } from '@/lib/supabase/server';
import type { PublishedRead } from '@/lib/updates/store';

const TABLE = 'published_reads';
/** A session is its New York day. */
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

type Answer = { data?: unknown; error?: { code?: string } | null };

/** The outcome only: never the read's words. */
function note(event: string, error: unknown): void {
  console.warn(JSON.stringify({ at: 'published_reads', event, code: (error as { code?: string } | null)?.code ?? 'error' }));
}

/** A row is only shown when it is a whole read: a damaged one is no read, never half of one. */
const Saved = z.object({
  kind: z.literal('market_read'),
  session: z.string().regex(DAY_RE),
  factsHash: z.string(),
  publishedAt: z.string().min(1),
  updatedAt: z.string().optional(),
  figures: z.array(z.object({ title: z.string(), lines: z.array(z.string()) })),
  prose: z.string().nullable(),
  proseNote: z.string().nullable(),
  writer: z.object({ provider: z.string(), model: z.string() }).nullable(),
});

/** Keep a copy of a read that has just been published. True when the row was written. */
export async function saveReadCopy(read: PublishedRead, client: SupabaseLike | null = createSupabaseServiceClient()): Promise<boolean> {
  if (!client) return false;
  try {
    const row = { session_day: read.session, read, published_at: read.publishedAt, saved_at: new Date().toISOString() };
    const made = (await client.from(TABLE).upsert(row, { onConflict: 'session_day' })) as Answer;
    if (made.error) note('copy_not_saved', made.error);
    return !made.error;
  } catch (error) {
    note('copy_not_saved', error);
    return false;
  }
}

/** The newest saved read, or null when there is none or it could not be read. */
export async function loadSavedRead(client: SupabaseLike | null = createSupabaseServiceClient()): Promise<PublishedRead | null> {
  if (!client) return null;
  try {
    const found = (await client.from(TABLE).select('session_day, read').order('session_day', { ascending: false }).limit(1)) as Answer;
    if (found.error) {
      note('copy_not_read', found.error);
      return null;
    }
    const [row] = Array.isArray(found.data) ? (found.data as Array<{ session_day?: unknown; read?: unknown }>) : [];
    if (!row) return null;
    const read = Saved.safeParse(row.read);
    // The row's day and the read's own day must agree: a read is never shown under another day's key.
    if (!read.success || read.data.session !== row.session_day) {
      note('copy_not_whole', null);
      return null;
    }
    return read.data;
  } catch (error) {
    note('copy_not_read', error);
    return null;
  }
}
