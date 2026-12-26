/**
 * Who the goal message is for, and whether today's has gone, when the shared store may not answer. SERVER-ONLY.
 *
 * The store is always asked first. Only when it does not answer at all:
 * - the owner is the reader whose account has a confirmed email that `isFounder` knows, at the one private chat that
 *   account confirmed as its own. No such account, more than one chat, or no answer: nobody;
 * - the claim is the row in `read_claims` alone.
 * `withoutStore` says whether that is allowed. The app passes GOAL_RULE_STANDS, so it only ever reaches an owner.
 *
 * A send always has its row in the database, whichever way it was claimed, so a store that comes back cannot let a
 * second copy through. When the database does not answer, nothing is sent (ClaimUnanswered) and a later firing asks
 * again. The friends' reads keep their own rule (durableReadClaims).
 *
 * No email and no chat leaves here for a log: only which way was used, and why nobody was due.
 */
import { isFounder } from '@/lib/auth/founder';
import type { SupabaseLike } from '@/lib/subscribe-store';
import type { Connected, NotDue } from './goal-send';
import { claimRow, releaseRow, type ReadClaims } from './read-claims';
import { CircleStoreUnreachable } from './store';

/** How long all the email look-ups get. */
const EMAILS_WITHIN_MS = 5_000;

export class ClaimUnanswered extends Error {
  constructor() {
    super('goal message: the claim was not answered');
    this.name = 'ClaimUnanswered';
  }
}

export interface GoalChecksUsed {
  ownerBy: 'store' | 'account' | null;
  claimBy: 'store' | 'database' | null;
  /** Only when the account decided and nobody was due: the true reason, in place of the sender's. */
  why?: NotDue;
}

interface Store extends Pick<ReadClaims, 'claimOnce' | 'releaseOnce'> {
  ownerIds(): Promise<string[]>;
}

interface Accounts {
  auth: { admin: { getUserById(id: string): PromiseLike<{ data: { user: { email?: string; email_confirmed_at?: string } | null }; error: unknown }> } };
}

/** The account's email once it is confirmed, or null. Throws when it cannot be read. */
export async function confirmedEmail(accounts: Accounts, userId: string): Promise<string | null> {
  const { data, error } = await accounts.auth.admin.getUserById(userId);
  if (error) throw new Error('the account could not be read');
  return data.user?.email_confirmed_at ? (data.user.email ?? null) : null;
}

/** A person's own chat with the bot. A group's id is negative, and everyone in it would see the message. */
const isPrivateChat = (chatId: string): boolean => /^[1-9]\d*$/.test(chatId);

async function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timed out')), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export function goalChecks({ store, client, emailOf, withoutStore }: { store: Store; client: SupabaseLike; emailOf: (userId: string) => Promise<string | null>; withoutStore: boolean }) {
  const used: GoalChecksUsed = { ownerBy: null, claimBy: null };
  /** Once it has not answered, this firing does not wait for it again: the row in the database decides. */
  let away = false;
  const storeAway = (error: unknown) => (away ||= withoutStore && error instanceof CircleStoreUnreachable);

  const founders = async (people: Connected[]) => {
    const known = await Promise.all(people.map(async (person) => isFounder(await emailOf(person.userId))));
    return people.filter((_, i) => known[i]);
  };

  return {
    /** Which way answered, for the log. */
    used: (): GoalChecksUsed => ({ ...used }),

    async ownerIds(connected: Connected[]): Promise<string[]> {
      try {
        const ids = await store.ownerIds();
        used.ownerBy = 'store';
        return ids;
      } catch (error) {
        if (!storeAway(error)) throw error;
        try {
          return await within(EMAILS_WITHIN_MS, (async () => {
            const due = await founders(connected.filter((person) => !person.notDue));
            // Nobody left out is ever written to: they are looked up only to say why.
            const leftOut = due.length ? [] : await founders(connected.filter((person) => person.notDue));
            const chats = [...new Set(due.flatMap((person) => person.chats))];
            const one = chats.length === 1 && isPrivateChat(chats[0]!);
            used.ownerBy = 'account';
            if (!one) used.why = due.length ? (chats.length > 1 ? 'several_chats' : 'no_chat') : (leftOut[0]?.notDue ?? (connected.length ? 'not_owner' : 'no_chat'));
            return one ? chats : [];
          })());
        } catch {
          // Whose account it is could not be read: the store's own failure stands, and nothing is sent.
          throw error;
        }
      }
    },

    claims: {
      async claimOnce(key: string, ttlSeconds: number): Promise<boolean> {
        let inStore = false;
        if (!away) {
          try {
            inStore = await store.claimOnce(key, ttlSeconds);
            used.claimBy ??= 'store';
            if (!inStore) return false;
          } catch (error) {
            if (!storeAway(error)) throw error;
          }
        }
        if (away) used.claimBy = 'database';
        const row = await claimRow(client, key);
        if (row === 'ours') return true;
        if (row === 'held') return false;
        // Given back, so that a later firing can ask again.
        if (inStore) await store.releaseOnce(key).catch(() => undefined);
        throw new ClaimUnanswered();
      },
      async releaseOnce(key: string): Promise<void> {
        await releaseRow(client, key);
        if (away) return;
        await store.releaseOnce(key).catch((error: unknown) => {
          if (!storeAway(error)) throw error;
        });
      },
    },
  };
}
