/** A failed findings read in live mode is "unavailable", not an empty list the page fills with samples. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const createSupabaseServerClient = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: () => createSupabaseServerClient() }));

import { getLiveFindings } from '@/lib/findings/server';

function client(events: { data: unknown; error: unknown }, auth: { user: unknown; error?: unknown } = { user: { id: 'u1' } }) {
  const chain: Record<string, unknown> = { then: (r: (v: unknown) => unknown) => Promise.resolve(events).then(r) };
  for (const m of ['select', 'order', 'limit']) chain[m] = () => chain;
  return { auth: { getUser: async () => ({ data: { user: auth.user }, error: auth.error ?? null }) }, from: () => chain };
}

beforeEach(() => createSupabaseServerClient.mockReset());

describe('getLiveFindings', () => {
  it('is unavailable when the events read fails', async () => {
    createSupabaseServerClient.mockResolvedValue(client({ data: null, error: { message: 'down' } }));
    expect(await getLiveFindings()).toEqual({ findings: [], unavailable: true });
  });

  it('is unavailable when the auth server cannot be reached', async () => {
    createSupabaseServerClient.mockResolvedValue(
      client({ data: [], error: null }, { user: null, error: { name: 'AuthRetryableFetchError' } }),
    );
    expect(await getLiveFindings()).toEqual({ findings: [], unavailable: true });
  });

  it.each([
    ['without Supabase', null],
    ['with no events yet', client({ data: [], error: null })],
    ['signed out', client({ data: [], error: null }, { user: null })],
  ])('is simply empty %s', async (_label, value) => {
    createSupabaseServerClient.mockResolvedValue(value);
    expect(await getLiveFindings()).toEqual({ findings: [], unavailable: false });
  });
});
