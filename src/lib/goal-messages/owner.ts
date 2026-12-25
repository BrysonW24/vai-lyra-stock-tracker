/**
 * Who the goal message page is open to: the accounts the message itself goes to, and nobody else. SERVER-ONLY.
 * An owner's chat counts only when this account confirmed it, the same proof every send asks for. A proof that
 * cannot be read is "no". An owner list that cannot be read throws, so the page can say it did not load.
 */
import { provenChatIds } from '@/lib/notifications/chat-proof';
import type { SupabaseLike } from '@/lib/subscribe-store';

export interface OwnerIo {
  /** The service client: the proofs are not readable by a reader. */
  client: SupabaseLike | null;
  ownerIds: () => Promise<string[]>;
}

export async function getsGoalMessages({ client, ownerIds }: OwnerIo, userId: string): Promise<boolean> {
  if (!client) return false;
  const proven = await provenChatIds(client, userId);
  if (!proven.size) return false;
  return (await ownerIds()).some((id) => proven.has(id));
}
