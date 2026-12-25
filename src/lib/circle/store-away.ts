/**
 * What the scheduled sender is told when the shared store does not answer.
 *
 * The store holds the friends list and every claim, so with it away the read cannot be finished:
 * the route answers `store_unreachable` (503). Usually nobody got a copy, because the first store
 * call comes before anything else; but the store can go part way down the list, or on the last
 * claim after everyone has theirs, so some copies may have gone. Claims already stop a second copy
 * when a later firing tries again. Each read is fired several times (the
 * friends read four times, the account reads through the day), and every one of those firings used
 * to page the operator for the same outage.
 *
 * `page` says whether this firing is the one that pages. The store that would remember is the one
 * that is away, so the database remembers instead: one row in `read_claims` (migration 127) per
 * read, keyed by the audience, the read and the Sydney day - never by a person. The first firing
 * writes the row and pages; a later firing finds it and stays quiet. If the database cannot say,
 * the firing pages: a page too many, never an outage nobody heard about.
 */
import { createHash } from 'node:crypto';
import type { SupabaseLike } from '@/lib/subscribe-store';

/** How long the database gets to answer before the firing pages anyway. */
export const PAGE_LIMIT_MS = 1_500;

const TABLE = 'read_claims';

export interface AwayRequest {
  kind: 'morning' | 'evening';
  audience?: 'circle' | 'accounts' | 'goal';
  rehearsal?: boolean;
  force?: boolean;
}

/** One key per read: the friends read by its kind and day; account reads and the goal message by the day. */
export function storeAwayKey(request: AwayRequest, sydneyDay: string): string {
  const audience = request.audience ?? 'circle';
  return audience === 'circle' ? `store-away:circle:${request.kind}:${sydneyDay}` : `store-away:${audience}:${sydneyDay}`;
}

/** True the first time this key is seen, and whenever the database cannot say. Never throws. */
export async function pageOnce(key: string, client: SupabaseLike | null, limitMs: number = PAGE_LIMIT_MS): Promise<boolean> {
  if (!client) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const claim_hash = createHash('sha256').update(key).digest('hex');
    const made = (await Promise.race([
      Promise.resolve(client.from(TABLE).insert({ claim_hash, state: 'held' })),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timed_out')), limitMs);
      }),
    ])) as { error?: { code?: string } | null };
    // 23505: the row is already there, so an earlier firing of this read has paged.
    return made?.error?.code !== '23505';
  } catch {
    return true;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * The body of the 503. A rehearsal and a forced re-send are started by hand (a forced one is what
 * someone tries after the first page): each always says so, and never uses up the read's one page.
 */
export async function storeAwayAnswer(request: AwayRequest, sydneyDay: string, client: SupabaseLike | null, limitMs: number = PAGE_LIMIT_MS): Promise<{ ok: false; reason: 'store_unreachable'; page: boolean }> {
  const page = request.rehearsal || request.force ? true : await pageOnce(storeAwayKey(request, sydneyDay), client, limitMs);
  return { ok: false, reason: 'store_unreachable', page };
}
