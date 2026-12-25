/**
 * Who the goal message is for, and whether today's has gone, when the shared store may not answer. SERVER-ONLY.
 *
 * The store is always asked first. Only when it does not answer at all:
 * - the owner is the one private chat in TELEGRAM_CHAT_ID, and with none set the failure stands, so nothing is sent;
 * - the claim is the row in `read_claims` alone.
 * `withoutStore` says whether that is allowed. The app passes GOAL_RULE_STANDS, so it only ever reaches an owner.
 *
 * A send always has its row in the database, whichever way it was claimed, so a store that comes back cannot let a
 * second copy through. When the database does not answer, nothing is sent (ClaimUnanswered) and a later firing asks
 * again. The friends' reads keep their own rule (durableReadClaims).
 */
import type { SupabaseLike } from '@/lib/subscribe-store';
import { claimRow, releaseRow, type ReadClaims } from './read-claims';
import { CircleStoreUnreachable } from './store';

export class ClaimUnanswered extends Error {
  constructor() {
    super('goal message: the claim was not answered');
    this.name = 'ClaimUnanswered';
  }
}

export interface GoalChecksUsed {
  ownerBy: 'store' | 'setting' | null;
  claimBy: 'store' | 'database' | null;
}

interface Store extends Pick<ReadClaims, 'claimOnce' | 'releaseOnce'> {
  ownerIds(): Promise<string[]>;
}

/** A person's own chat with the bot. A group's id is negative, and everyone in it would see the message. */
const privateChat = (value: string | undefined): string | null => /^[1-9]\d*$/.exec(value?.trim() ?? '')?.[0] ?? null;

export function goalChecks({ store, client, ownerChat, withoutStore }: { store: Store; client: SupabaseLike; ownerChat: string | undefined; withoutStore: boolean }) {
  const used: GoalChecksUsed = { ownerBy: null, claimBy: null };
  const storeAway = (error: unknown) => withoutStore && error instanceof CircleStoreUnreachable;

  return {
    /** Which of the two answered, for the log. */
    used: (): GoalChecksUsed => ({ ...used }),

    async ownerIds(): Promise<string[]> {
      try {
        const ids = await store.ownerIds();
        used.ownerBy = 'store';
        return ids;
      } catch (error) {
        const chat = privateChat(ownerChat);
        if (!storeAway(error) || !chat) throw error;
        used.ownerBy = 'setting';
        return [chat];
      }
    },

    claims: {
      async claimOnce(key: string, ttlSeconds: number): Promise<boolean> {
        let inStore = false;
        try {
          inStore = await store.claimOnce(key, ttlSeconds);
          used.claimBy ??= 'store';
          if (!inStore) return false;
        } catch (error) {
          if (!storeAway(error)) throw error;
          used.claimBy = 'database';
        }
        const row = await claimRow(client, key);
        if (row === 'ours') return true;
        if (row === 'held') return false;
        // Given back, so that a later firing can ask again.
        if (inStore) await store.releaseOnce(key).catch(() => undefined);
        throw new ClaimUnanswered();
      },
      async releaseOnce(key: string): Promise<void> {
        await releaseRow(client, key);
        await store.releaseOnce(key).catch((error: unknown) => {
          if (!storeAway(error)) throw error;
        });
      },
    },
  };
}
