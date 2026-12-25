/**
 * The database's copy of the session facts a market read is written from (migration 152,
 * `published_read_facts`), and what it lets the app do with the shared store away.
 *
 * The facts live in the shared store (store.ts), and the publish route only stores a read whose hash
 * matches the facts the app served. So while the store did not answer, no read could be published and
 * the saved read (saved-read.ts) had no figures to draw (25 Dec 2026). The facts are kept here as well:
 *   - the facts route saves them when it first computes a session, and reads them when the store is away
 *   - the publish route checks a read against them when the store is away
 *   - the Updates page draws the saved read's figures from them when the store is away
 * The store stays the first place read. Nothing here is asked while the store answers and holds what is
 * wanted.
 *
 * FIRST ONE WINS. A session's facts are saved once and never written over by a later computation, as in
 * the store: a read may be on its way that quotes their hash. The one exception is the rewrite from the
 * final volume (refresh.ts), where the publish route replaces them with the facts the new read quotes.
 *
 * A row is public market data, the same for every reader. Rows more than KEEP_DAYS older than the
 * session being saved are deleted at each save. Server only: the table has no policy.
 */
import { z } from 'zod';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { createSupabaseServiceClient } from '@/lib/supabase/server';
import type { SessionFacts } from '@/lib/updates/facts';
import type { LatestRead } from '@/lib/updates/last-read';
import { COPY_LIMIT_MS, DAY_RE, Saved, within, type Answer } from '@/lib/updates/saved-read-shape';
import { sessionView } from '@/lib/updates/session-view';
import type { PublishedRead } from '@/lib/updates/store';

const FACTS_TABLE = 'published_read_facts';
const READS_TABLE = 'published_reads';

/** How long a session's facts are kept. Nothing reads older ones: a writer catches up a few sessions at most. */
export const KEEP_DAYS = 30;

/** The outcome only: never a row's contents. */
function note(event: string, error: unknown): void {
  console.warn(JSON.stringify({ at: FACTS_TABLE, event, code: (error as { code?: string } | null)?.code ?? 'error' }));
}

/** Facts are only used whole: a damaged row is no facts, never some of them. */
const Facts = z.object({
  session: z.string().regex(DAY_RE),
  listed: z.number(),
  rows: z.array(
    z.object({
      symbol: z.string(),
      category: z.string(),
      stock_signals: z.array(z.object({ candle_time: z.string(), signal_score: z.number(), signal_status: z.string(), volume_ratio: z.number().nullable() })),
      stock_candles: z.array(z.object({ candle_time: z.string(), close: z.number() })),
    }),
  ),
  hash: z.string().min(1),
  computedAt: z.string().min(1),
});

/** The day `days` before a session, as the same YYYY-MM-DD. From the session itself, never the clock. */
function dayBefore(session: string, days: number): string {
  return new Date(Date.parse(`${session}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Keep a session's facts. True when the database now holds facts for that session: these, or the ones
 * saved first. With `replace` these are written over what is there (the rewrite from the final volume).
 */
export async function saveFactsCopy(
  facts: SessionFacts,
  { replace = false }: { replace?: boolean } = {},
  client: SupabaseLike | null = createSupabaseServiceClient(),
  limitMs: number = COPY_LIMIT_MS,
): Promise<boolean> {
  if (!client) return false;
  try {
    const row = { session_day: facts.session, facts, facts_hash: facts.hash, computed_at: facts.computedAt, saved_at: new Date().toISOString() };
    const made = (await within(limitMs, client.from(FACTS_TABLE).upsert(row, { onConflict: 'session_day', ignoreDuplicates: !replace }))) as Answer;
    if (made.error) {
      note('facts_not_saved', made.error);
      return false;
    }
  } catch (error) {
    note('facts_not_saved', error);
    return false;
  }
  // Old rows go at each save. A failed delete costs nothing: the next save tries again.
  try {
    const gone = (await within(limitMs, client.from(FACTS_TABLE).delete().lt('session_day', dayBefore(facts.session, KEEP_DAYS)))) as Answer;
    if (gone.error) note('old_facts_not_deleted', gone.error);
  } catch (error) {
    note('old_facts_not_deleted', error);
  }
  return true;
}

/**
 * The facts saved for a session. Null when there are none; 'unreadable' when the database could not say
 * (not applied, away, a damaged row), which a caller must not take for "none saved yet".
 */
export async function loadFactsCopy(session: string, client: SupabaseLike | null = createSupabaseServiceClient(), limitMs: number = COPY_LIMIT_MS): Promise<SessionFacts | null | 'unreadable'> {
  if (!client) return 'unreadable';
  try {
    const found = (await within(limitMs, client.from(FACTS_TABLE).select('session_day, facts, facts_hash').eq('session_day', session).limit(1))) as Answer;
    if (found.error) {
      note('facts_not_read', found.error);
      return 'unreadable';
    }
    const [row] = Array.isArray(found.data) ? (found.data as Array<{ session_day?: unknown; facts?: unknown; facts_hash?: unknown }>) : [];
    if (!row) return null;
    const facts = Facts.safeParse(row.facts);
    // The row's day and hash must be the facts' own: facts are never used under another session's key.
    if (!facts.success || facts.data.session !== row.session_day || facts.data.session !== session || facts.data.hash !== row.facts_hash) {
      note('facts_not_whole', null);
      return 'unreadable';
    }
    return facts.data;
  } catch (error) {
    note('facts_not_read', error);
    return 'unreadable';
  }
}

/** The facts saved for a session, when there are some and they could be read. */
export async function savedFacts(session: string): Promise<SessionFacts | null> {
  const facts = await loadFactsCopy(session);
  return facts === 'unreadable' ? null : facts;
}

/** The saved copy of one session's read (migration 147), or null when there is none or it could not be read. */
export async function loadSavedReadFor(session: string, client: SupabaseLike | null = createSupabaseServiceClient(), limitMs: number = COPY_LIMIT_MS): Promise<PublishedRead | null> {
  if (!client) return null;
  try {
    const found = (await within(limitMs, client.from(READS_TABLE).select('session_day, read').eq('session_day', session).limit(1))) as Answer;
    if (found.error) return null;
    const [row] = Array.isArray(found.data) ? (found.data as Array<{ session_day?: unknown; read?: unknown }>) : [];
    const read = row ? Saved.safeParse(row.read) : null;
    return read?.success && read.data.session === row?.session_day && read.data.session === session ? read.data : null;
  } catch {
    return null;
  }
}

/**
 * The page's read with its figures, when the read shown is the database's copy: the figures are drawn
 * from the facts saved beside it. Never one read's words with another's numbers: the facts must be the
 * ones the read quotes. Anything else is returned as it came.
 */
export async function withSavedFigures(latest: LatestRead | null, facts: (session: string) => Promise<SessionFacts | null> = savedFacts): Promise<LatestRead | null> {
  if (!latest?.read || !latest.failed?.saved || latest.figures) return latest;
  const saved = await facts(latest.read.session).catch(() => null);
  if (!saved || saved.hash !== latest.read.factsHash) return latest;
  return { ...latest, figures: { view: sessionView(saved, 'worker'), computedAt: saved.computedAt } };
}
