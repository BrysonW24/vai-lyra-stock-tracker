import { after } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { within } from '@/lib/updates/saved-read-shape';
import { cardIdea, readIdeas, type CardIdea } from './read-idea';

/** Home is not drawn until this is known, so the card never grows. It waits no longer than this. */
export const HOME_IDEA_MS = 2_500;

/** The goal card's idea for the reader who is signed in, by the one rule Test an idea uses. Never throws. */
export async function readHomeIdea(nowMs: number): Promise<CardIdea> {
  const read = (async (): Promise<CardIdea> => {
    const client = await createSupabaseServerClient();
    const user = client ? (await client.auth.getUser()).data.user : null;
    return client && user ? cardIdea(await readIdeas(client as unknown as SupabaseLike, user.id, nowMs)) : { state: 'failed' };
  })().catch((): CardIdea => ({ state: 'failed' }));
  try {
    return await within(HOME_IDEA_MS, read);
  } catch {
    // Too late for this page. It still finishes, so the shared list is kept and the next open has it.
    try {
      after(() => read);
    } catch {
      // Not inside a request: there is nothing to keep going.
    }
    return { state: 'failed' };
  }
}
