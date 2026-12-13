/**
 * What the next steps are chosen from. SERVER ONLY. A device-held book is used only when the reader
 * sent it; an account is read under the reader's own session. Anything that cannot be read is left
 * out - suggestions never fail an answer.
 */
import { loadReaderCard } from '@/lib/ai/card-grounding';
import type { ContextCard } from '@/lib/ai/context-card';
import { listFacts } from '@/lib/ai/memory';
import { NO_INTERESTS, type ReaderInterests } from '@/lib/ai/next-steps';
import type { SoloDeviceContext } from '@/lib/ai/chat-context';
import { normaliseProfile } from '@/lib/preferences/profile';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const WAIT_MS = 2_000;

/** The names asked about and the remembered sentences: the two the card does not carry. */
async function learned(): Promise<Pick<ReaderInterests, 'noticed' | 'facts'>> {
  const client = await createSupabaseServerClient();
  const userId = client ? (await client.auth.getUser()).data.user?.id : undefined;
  if (!client || !userId) return { noticed: [], facts: [] };
  const [preference, facts] = await Promise.all([
    client.from('preference_profiles').select('profile').eq('user_id', userId).limit(1),
    listFacts(client, userId),
  ]);
  return {
    noticed: normaliseProfile(preference.data?.[0]?.profile).noticed.map((entry) => entry.symbol),
    facts: facts.ok ? facts.value.map((entry) => entry.fact) : [],
  };
}

async function within<T>(work: Promise<T>, otherwise: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(otherwise), WAIT_MS);
  });
  return Promise.race([work.catch(() => otherwise), late]).finally(() => clearTimeout(timer));
}

/** `card` when the caller has already read it; leave it out to have it read here. */
export async function readerInterests(input: { authenticated: boolean; soloContext: SoloDeviceContext | null; card?: ContextCard | null }): Promise<ReaderInterests> {
  if (input.soloContext) {
    // Withheld: the book stays on the device, so no step may be about it.
    if (input.soloContext.withheld) return NO_INTERESTS;
    return {
      ...NO_INTERESTS,
      holdings: input.soloContext.holdings.map((row) => row.symbol),
      watching: input.soloContext.watchlist.map((row) => row.symbol),
    };
  }
  if (!input.authenticated) return NO_INTERESTS;
  const [card, more] = await Promise.all([
    input.card !== undefined ? Promise.resolve(input.card) : loadReaderCard(),
    within(learned(), { noticed: [], facts: [] }),
  ]);
  return {
    holdings: [...new Set((card?.holdings ?? []).map((row) => row.symbol))],
    watching: card?.follows.watch ?? [],
    subjects: card?.follows.subjects ?? [],
    ...more,
  };
}
