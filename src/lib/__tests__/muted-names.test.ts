/** What the reader muted, for Home's one idea. Not read is not the same as nothing muted. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ answer: { data: [], error: null } as { data: unknown; error: unknown }, user: { id: 'reader' } as object | null }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: at.user } }) },
    from: () => ({ select: () => ({ eq: () => ({ limit: async () => at.answer }) }) }),
  }),
}));
import { readMuted } from '@/lib/muted-names';

beforeEach(() => { at.user = { id: 'reader' }; at.answer = { data: [], error: null }; });

describe('the names a reader muted', () => {
  it('are left out by name, and nothing is when they muted nothing', async () => {
    at.answer = { data: [{ muted_symbols: ['nvda'], muted_themes: null }], error: null };
    const muted = await readMuted();
    expect([muted!('NVDA'), muted!('BHP.AX')]).toEqual([true, false]);
    at.answer = { data: [], error: null };
    expect((await readMuted())!('NVDA')).toBe(false);
  });

  it('are not known when the read failed or nobody is signed in', async () => {
    at.answer = { data: null, error: { message: 'down' } };
    expect(await readMuted()).toBeNull();
    at.user = null;
    expect(await readMuted()).toBeNull();
  });
});
