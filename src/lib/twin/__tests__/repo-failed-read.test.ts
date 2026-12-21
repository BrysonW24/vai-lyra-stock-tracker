/**
 * A history that could not be read is not an empty history. Supabase answers a failed read with
 * { error } and does not throw, so the loader used to hand the page no rows, and the page told a reader
 * with history "Lyra is still learning how you trade". Now it gets no profile, and says it could not load.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

interface Reply { data: unknown; error: unknown }
const db = vi.hoisted(() => ({ replies: {} as Record<string, { data: unknown; error: unknown }> }));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'reader-1' } } }) },
    // Answers as Supabase does: a failed read resolves with an error, it does not throw.
    from: (table: string) => {
      const answer = (none: unknown): Promise<Reply> => Promise.resolve(db.replies[table] ?? { data: none, error: null });
      const chain = { select: () => chain, eq: () => chain, order: () => chain, limit: () => answer([]), maybeSingle: () => answer(null) };
      return chain;
    },
  }),
}));
vi.mock('@/lib/ai/user-context', () => ({ getUserConstraints: async () => null }));

import { loadTwinAffinity, loadTwinReflection } from '../repo';

const failed: Reply = { data: null, error: { message: 'the read failed' } };

afterEach(() => {
  db.replies = {};
});

describe('the trading profile, when a read fails', () => {
  it.each(['paper_trades', 'watchlist_items'])('is no profile when %s could not be read', async (table) => {
    db.replies[table] = failed;
    expect(await loadTwinReflection()).toBeNull();
    expect(await loadTwinAffinity()).toBeNull();
  });

  it('is still a profile when only the attention read fails, as before', async () => {
    db.replies.interaction_events = failed;
    expect(await loadTwinReflection()).not.toBeNull();
  });

  it('is a profile that is still learning when the history was read and is empty', async () => {
    const twin = await loadTwinReflection();
    expect(twin).not.toBeNull();
    expect(twin?.hasEnoughData).toBe(false);
  });
});
