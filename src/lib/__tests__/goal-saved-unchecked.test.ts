/** A sign-in that could not be checked is not a signed-out reader: their goal is "not loaded", never "Sign in to set a goal". */
import { beforeEach, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ error: null as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: null }, error: at.error }) } }) }));

import { readSavedGoal } from '@/lib/goal-saved';

beforeEach(() => { at.error = null; });

it.each([
  ['too many requests', { name: 'AuthApiError', status: 429 }],
  ['no connection', { name: 'AuthRetryableFetchError', status: 0 }],
])('%s: not loaded', async (_why, error) => {
  at.error = error;
  expect(await readSavedGoal()).toEqual({ state: 'unread' });
});

it('no session: signed out', async () => {
  at.error = { name: 'AuthSessionMissingError', status: 400 };
  expect(await readSavedGoal()).toEqual({ state: 'signed_out' });
});
