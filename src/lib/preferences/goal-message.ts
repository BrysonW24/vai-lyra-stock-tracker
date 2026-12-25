/**
 * Whether the one goal message a day is being sent at all, and whether a person turned theirs off. Their choice is
 * kept inside their preference profile (preference_profiles), beside the choice about the morning and evening reads.
 */
import type { SupabaseLike } from '@/lib/subscribe-store';

/**
 * The rule in notifications/dispatch.ts that no line speaks of a goal still stands. While it does, nothing
 * is sent: not with the switch on, and not in a rehearsal. Lifting it is the founder's decision, and is made here and in dispatch.ts in one change.
 */
export const GOAL_RULE_STANDS: boolean = true;

/** Off unless exactly '1'. The founder turns it on. */
export const goalSwitchOn = (): boolean => process.env.GOAL_MESSAGE_ENABLED?.trim() === '1';

export interface GoalMessageChoice {
  on: boolean;
}

/** On unless they turned it off: it only ever goes to a person who set a goal. */
export function goalMessageOf(profile: unknown): GoalMessageChoice {
  const kept = profile && typeof profile === 'object' ? (profile as { goalMessage?: { on?: unknown } | null }).goalMessage : null;
  return { on: kept?.on !== false };
}

/** Everything else in the profile stays. False when it could not be saved. */
export async function saveGoalMessage(client: SupabaseLike, userId: string, on: boolean): Promise<boolean> {
  const current = await client.from('preference_profiles').select('profile').eq('user_id', userId).maybeSingle();
  if (current.error) return false;
  const kept = (current.data as { profile?: Record<string, unknown> } | null)?.profile;
  const profile = { ...(kept ?? {}), goalMessage: { on } };
  const { error } = current.data
    ? await client.from('preference_profiles').update({ profile, updated_at: new Date().toISOString() }).eq('user_id', userId)
    : await client.from('preference_profiles').insert({ user_id: userId, profile });
  return !error;
}
