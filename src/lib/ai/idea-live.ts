/**
 * Today's idea for Ask, by the one rule Home's goal card and Test an idea use (loop/read-idea.ts), so Ask never names
 * another company on the same day. An account's names are read for it. Someone with no account has only what they sent.
 */
import { chooseIdeas, readIdeas, type ChosenIdeas } from '@/lib/loop/read-idea';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { within } from '@/lib/updates/saved-read-shape';

/** The reader is waiting for an answer, so a choice slower than this is told as not read. */
export const ASK_IDEA_MS = 6_000;

/** `sent` is what a reader with no account holds and watches, when they sent it. Never throws: a read that broke is 'failed'. */
export async function readAskIdeas(authenticated: boolean, sent: readonly string[], now: Date): Promise<ChosenIdeas> {
  const read = (async (): Promise<ChosenIdeas> => {
    const client = await createSupabaseServerClient();
    if (!client) return { state: 'failed' };
    const db = client as unknown as SupabaseLike;
    if (!authenticated) return chooseIdeas(db, now.getTime(), { held: [...sent], watched: [], muted: () => false });
    const { user } = (await client.auth.getUser()).data;
    return user ? readIdeas(db, user.id, now.getTime()) : { state: 'failed' };
  })();
  return within(ASK_IDEA_MS, read).catch((): ChosenIdeas => ({ state: 'failed' }));
}
