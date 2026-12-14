/**
 * Whether an account gets the morning and evening read on Telegram, and whether it has been told
 * about them. Kept inside the person's preference profile (preference_profiles). On unless they
 * turned it off.
 */
import type { SupabaseLike } from '@/lib/subscribe-store';

/** Whether the reads are being sent at all. Off unless exactly '1'. Kept here, apart from the sender, so a screen's route can ask without carrying the model code. */
export const accountReadsOn = (): boolean => process.env.ACCOUNT_READS_ENABLED?.trim() === '1';

export interface MarketReads {
  on: boolean;
  /** When they were told the reads exist: at connect, or by the one announcement. Null = not yet. */
  toldAt: string | null;
}

export function marketReadsOf(profile: unknown): MarketReads {
  const raw = (profile && typeof profile === 'object' ? (profile as { marketReads?: unknown }).marketReads : null) as { on?: unknown; toldAt?: unknown } | null | undefined;
  return { on: raw?.on !== false, toldAt: typeof raw?.toldAt === 'string' && Number.isFinite(Date.parse(raw.toldAt)) ? raw.toldAt : null };
}

/** Change only what is given; everything else in the profile stays. False when it could not be saved. */
export async function saveMarketReads(client: SupabaseLike, userId: string, change: Partial<MarketReads>): Promise<boolean> {
  const current = await client.from('preference_profiles').select('profile').eq('user_id', userId).maybeSingle();
  if (current.error) return false;
  const profile = (current.data as { profile?: Record<string, unknown> } | null)?.profile;
  const next = { ...(profile ?? {}), marketReads: { ...marketReadsOf(profile), ...change } };
  const { error } = current.data
    ? await client.from('preference_profiles').update({ profile: next, updated_at: new Date().toISOString() }).eq('user_id', userId)
    : await client.from('preference_profiles').insert({ user_id: userId, profile: next });
  return !error;
}
