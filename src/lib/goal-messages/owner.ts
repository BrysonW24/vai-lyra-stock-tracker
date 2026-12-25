/**
 * Who the goal message page is open to: the accounts the message itself goes to, and nobody else. SERVER-ONLY.
 * An owner's chat counts only when this account confirmed it, the same proof every send asks for. An owner who paused
 * the messages can still read their old ones.
 *
 * The message goes to the owners alone while GOAL_RULE_STANDS (lib/preferences/goal-message.ts). When that changes,
 * change this with it, or the page stays shut to people who get the message.
 *
 * It throws when it cannot be told, so the page says it did not load. A send takes a failed read of the proof as "no"
 * (lib/notifications/chat-proof.ts), so the same table is read here on its own.
 */
import { rows } from '@/lib/circle/read-sources';
import type { SupabaseLike } from '@/lib/subscribe-store';

export interface OwnerIo {
  /** The service client: the proofs are not readable by a reader. */
  client: SupabaseLike | null;
  ownerIds: () => Promise<string[]>;
}

export async function getsGoalMessages({ client, ownerIds }: OwnerIo, userId: string): Promise<boolean> {
  if (!client) throw new Error('no service client');
  const proofs = await rows<{ chat_id: string | null }>(client.from('telegram_chat_proofs').select('chat_id').eq('user_id', userId));
  const proven = new Set(proofs.map((proof) => String(proof.chat_id ?? '')).filter(Boolean));
  if (!proven.size) return false;
  return (await ownerIds()).some((id) => proven.has(id));
}
