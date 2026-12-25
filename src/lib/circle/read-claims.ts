/**
 * The claim on one copy of a scheduled read, kept in the database as well as in the shared cache.
 *
 * The cache key alone used to decide whether a copy had been sent. Those keys carry an expiry and
 * the friends list does not, so a store that sheds expiring keys first loses exactly the claims and
 * the next firing of the slot sends a second copy. A claim is now also a row in `read_claims`
 * (migration 127), written before the send. The cache stays the fast path: a key that is still there
 * answers without a database call.
 *
 * It only ever stops a second copy:
 * - cache says claimed                      -> not ours, no database call;
 * - cache says free, row is new             -> ours;
 * - cache says free, row is held            -> the cache key was lost: not ours (the second copy stopped);
 * - cache says free, row was given back     -> ours (the retry of a send that did not arrive);
 * - the database cannot answer, or is absent -> the cache decides, as before this existed.
 *
 * The row is a SHA-256 of the claim key: no chat id, no account id, no text.
 */
import { createHash } from 'node:crypto';
import type { SupabaseLike } from '@/lib/subscribe-store';

/** What the read senders need of a claim keeper. CircleStore is one (cache only). */
export interface ReadClaims {
  claimOnce(key: string, ttlSeconds: number): Promise<boolean>;
  releaseOnce(key: string): Promise<void>;
  holdOnce(key: string, ttlSeconds: number): Promise<void>;
}

const TABLE = 'read_claims';
const hashOf = (key: string): string => createHash('sha256').update(key).digest('hex');

type Answer = { data?: unknown; error?: { code?: string } | null };

/** Counts and outcomes only: never a key, a chat or an account. */
function note(event: string, error: unknown): void {
  console.warn(JSON.stringify({ at: 'read_claims', event, code: (error as { code?: string } | null)?.code ?? 'error' }));
}

/**
 * Take the row for `key`. `ours`: new, or given back before. `held`: this copy has gone. `not_recorded`: the table did
 * not answer, or is absent. `unreadable`: there is a row, and whether it is held could not be read.
 */
export async function claimRow(client: SupabaseLike, key: string): Promise<'ours' | 'held' | 'not_recorded' | 'unreadable'> {
  const claim_hash = hashOf(key);
  try {
    const made = (await client.from(TABLE).insert({ claim_hash, state: 'held' })) as Answer;
    if (!made.error) return 'ours';
    if (made.error.code !== '23505') {
      note('claim_not_recorded', made.error);
      return 'not_recorded';
    }
    // The row exists. Take it only if it was given back; a held row means this copy has gone.
    const taken = (await client.from(TABLE).update({ state: 'held', claimed_at: new Date().toISOString() }).eq('claim_hash', claim_hash).eq('state', 'released').select('claim_hash')) as Answer;
    if (taken.error) {
      note('claim_unreadable', taken.error);
      return 'unreadable';
    }
    return Array.isArray(taken.data) && taken.data.length > 0 ? 'ours' : 'held';
  } catch (error) {
    note('claim_not_recorded', error);
    return 'not_recorded';
  }
}

/** Give the row for `key` back. Never throws. */
export async function releaseRow(client: SupabaseLike, key: string): Promise<void> {
  try {
    const freed = (await client.from(TABLE).update({ state: 'released' }).eq('claim_hash', hashOf(key))) as Answer;
    if (freed.error) note('release_not_recorded', freed.error);
  } catch (error) {
    note('release_not_recorded', error);
  }
}

export function durableReadClaims(cache: ReadClaims, client: SupabaseLike | null): ReadClaims {
  if (!client) return cache;
  return {
    async claimOnce(key, ttlSeconds) {
      if (!(await cache.claimOnce(key, ttlSeconds))) return false;
      const row = await claimRow(client, key);
      // `unreadable` is treated as held, so the worst case is a copy not sent, never two.
      return row === 'ours' || row === 'not_recorded';
    },
    async releaseOnce(key) {
      await releaseRow(client, key);
      await cache.releaseOnce(key);
    },
    async holdOnce(key, ttlSeconds) {
      await cache.holdOnce(key, ttlSeconds);
      try {
        const held = (await client.from(TABLE).upsert({ claim_hash: hashOf(key), state: 'held', claimed_at: new Date().toISOString() }, { onConflict: 'claim_hash' })) as Answer;
        if (held.error) note('hold_not_recorded', held.error);
      } catch (error) {
        note('hold_not_recorded', error);
      }
    },
  };
}
