import { afterEach, describe, expect, it, vi } from 'vitest';

interface MockUser {
  id: string;
  email?: string;
  created_at?: string;
}

const hoisted = vi.hoisted(() => ({
  client: null as null | {
    auth: { getUser: () => Promise<{ data: { user: MockUser | null }; error?: { name: string; status?: number } }> };
    from?: (table: string) => unknown;
  },
  freePool: false,
  daySpent: false,
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => hoisted.client,
}));

vi.mock('@/lib/ai/credentials', () => ({
  openFirstEnabled: () => true,
  getAiRuntimeStatus: () => ({
    hostedOpenAi: true,
    hostedOpenAiModel: 'server-model',
    sharedGoogle: false,
    freePool: hoisted.freePool,
  }),
}));

vi.mock('@/lib/ai/free-pool', () => ({ freeDaySpent: async () => hoisted.daySpent }));

vi.mock('@/lib/ai/gateway', () => ({
  providerBreakerStatus: () => ({ openai: { open: false, consecutiveFailures: 0 } }),
}));

import { smallCompanies } from '@/lib/ai/small-company-risk';
import { GET } from '../route';

/** Build a mock Supabase client for a signed-in user with a given profiles.ai_included grant. */
function signedInClient(user: MockUser, granted: boolean | null) {
  return {
    auth: { getUser: async () => ({ data: { user } }) },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: granted == null ? null : { ai_included: granted } }),
        }),
      }),
    }),
  };
}

const RUNTIME = {
  hostedOpenAi: true,
  hostedOpenAiModel: 'server-model',
  sharedGoogle: false,
  freePool: false,
  freeAvailable: false,
  breakers: { openai: { open: false, consecutiveFailures: 0 } },
};

describe('GET /api/ai/status', () => {
  afterEach(() => {
    hoisted.client = null;
    hoisted.freePool = false;
    hoisted.daySpent = false;
    vi.unstubAllEnvs();
  });

  it('treats a Solo runtime with no auth stack as anonymous, exposing only whether a hosted mode exists', async () => {
    const response = await GET();
    expect(await response.json()).toEqual({ hostedAvailable: true, freeAvailable: false, authenticated: false });
  });

  it('treats a signed-out Community caller as anonymous', async () => {
    hoisted.client = { auth: { getUser: async () => ({ data: { user: null } }) } };
    const response = await GET();
    expect(await response.json()).toEqual({ hostedAvailable: true, freeAvailable: false, authenticated: false });
  });

  it('does not call a reader signed out when the sign-in service gave no answer', async () => {
    hoisted.freePool = true;
    hoisted.client = { auth: { getUser: async () => ({ data: { user: null }, error: { name: 'AuthRetryableFetchError', status: 0 } }) } };
    expect(await (await GET()).json()).toEqual({ hostedAvailable: true, freeAvailable: true });
    hoisted.client = { auth: { getUser: async () => { throw new Error('no connection'); } } };
    expect(await (await GET()).json()).toEqual({ hostedAvailable: true, freeAvailable: true });
  });

  it('does NOT treat profiles.ai_included as the owner grant - a user can write their own profile row', async () => {
    // Until migration 058 any signed-in account could set this flag on itself. The flag is still not
    // read: only the server's own allowlist marks the owner. (Every account is included anyway.)
    hoisted.client = signedInClient({ id: 'u-self', email: 'self@example.com' }, true);
    const body = (await (await GET()).json()) as { aiIncluded: boolean; granted: boolean; hostedAvailable: boolean };
    expect(body).toMatchObject({ aiIncluded: true, granted: false, hostedAvailable: true });
  });

  it('gives a GRANTED signed-in user the hosted mode (per-user)', async () => {
    vi.stubEnv('AI_INCLUDED_EMAILS', 'owner@example.com');
    hoisted.client = signedInClient({ id: 'u1', email: 'owner@example.com' }, null);
    const response = await GET();
    expect(await response.json()).toEqual({
      ...RUNTIME,
      hostedAvailable: true,
      hostedKeyOnDeployment: true,
      openFirst: true,
      aiIncluded: true,
      granted: true,
      authenticated: true,
    });
  });

  it('includes every signed-in user, with no trial: an old account with no grant gets the same as the owner', async () => {
    // Replaces the test that marked an account past its 14-day trial as bring-your-own-key.
    for (const user of [{ id: 'u2' }, { id: 'u3', email: 'friend@example.com', created_at: '2024-01-01T00:00:00Z' }]) {
      hoisted.client = signedInClient(user, false);
      const response = await GET();
      expect(await response.json()).toEqual({
        ...RUNTIME,
        hostedAvailable: true,
        hostedKeyOnDeployment: true,
        openFirst: true,
        aiIncluded: true,
        granted: false,
        authenticated: true,
      });
    }
  });

  it('reports the free pool to everyone, and the per-provider house keys only to a signed-in caller', async () => {
    hoisted.freePool = true;
    expect(await (await GET()).json()).toEqual({ hostedAvailable: true, freeAvailable: true, authenticated: false });

    hoisted.client = signedInClient({ id: 'u2' }, false);
    expect(await (await GET()).json()).toMatchObject({ freeAvailable: true, hostedOpenAi: true, sharedGoogle: false, aiIncluded: true, authenticated: true });
  });

  describe('once the day\'s free answers are spent', () => {
    /** The reader's own live rows by table; an Error is a read that failed. */
    function ownRows(rows: Record<string, string[] | Error>) {
      const asked: Array<Record<string, unknown>> = [];
      hoisted.client = {
        auth: { getUser: async () => ({ data: { user: { id: 'u6' } } }) },
        from: (table: string) => ({
          select: () => {
            const filters: Record<string, unknown> = { table };
            const found = rows[table] ?? [];
            const query = {
              eq(column: string, value: unknown) {
                filters[column] = value;
                return query;
              },
              limit: () => query,
              then(resolve: (value: unknown) => void) {
                asked.push(filters);
                resolve(found instanceof Error ? { data: null, count: null, error: found } : { data: found.map((symbol) => ({ symbol })), count: found.length, error: null });
              },
            };
            return query;
          },
        }),
      };
      return asked;
    }

    it('says so to anyone, and nothing before then', async () => {
      hoisted.freePool = true;
      expect(await (await GET()).json()).not.toHaveProperty('freeUsedUp');
      hoisted.daySpent = true;
      expect(await (await GET()).json()).toEqual({ hostedAvailable: true, freeAvailable: true, freeUsedUp: true, authenticated: false });
    });

    it('says nothing of it where there are no free answers to spend', async () => {
      hoisted.daySpent = true;
      expect(await (await GET()).json()).not.toHaveProperty('freeUsedUp');
    });

    it('names a stock the reader watches that has figures, never a small company, and whether they hold any', async () => {
      hoisted.freePool = true;
      hoisted.daySpent = true;
      const small = smallCompanies()[0]!.symbol;
      const asked = ownRows({ watchlist_items: [small, 'MSFT'], portfolio_positions: ['AMD'] });
      expect(await (await GET()).json()).toMatchObject({ freeUsedUp: true, watched: 'MSFT', holds: true });
      expect(asked.every((filters) => filters.user_id === 'u6' && filters.is_active === true)).toBe(true);
    });

    it('leaves out what it could not read, and reads no names while answers are left', async () => {
      hoisted.freePool = true;
      const early = ownRows({ watchlist_items: ['MSFT'], portfolio_positions: ['AMD'] });
      expect(await (await GET()).json()).not.toHaveProperty('watched');
      expect(early.map((filters) => filters.table)).toEqual(['watchlist_items']);
      hoisted.daySpent = true;
      ownRows({ watchlist_items: new Error('timeout'), portfolio_positions: new Error('timeout') });
      const body = await (await GET()).json();
      expect(body).toMatchObject({ freeUsedUp: true });
      expect(body).not.toHaveProperty('watched');
      expect(body).not.toHaveProperty('holds');
    });
  });

  describe('whether the reader watches anything, for the questions Ask opens on', () => {
    /** Live rows by table, and what was asked for: the reader's own, live, and only a count. */
    function rowsClient(rows: Record<string, number | Error>) {
      const reads: unknown[] = [];
      hoisted.client = {
        auth: { getUser: async () => ({ data: { user: { id: 'u5' } } }) },
        from: (table: string) => ({
          select: (_columns: string, options: unknown) => {
            const filters: Record<string, unknown> = {};
            const query = {
              eq(column: string, value: unknown) {
                filters[column] = value;
                return query;
              },
              then(resolve: (value: unknown) => void) {
                reads.push({ table, options, filters });
                const found = rows[table];
                resolve(found instanceof Error ? { count: null, error: found } : { count: found, error: null });
              },
            };
            return query;
          },
        }),
      };
      return reads;
    }

    it('says yes or no from the reader\'s own live rows, and reads no row itself', async () => {
      const reads = rowsClient({ watchlist_items: 0 });
      expect(await (await GET()).json()).toMatchObject({ authenticated: true, watches: false });
      expect(reads).toEqual([{ table: 'watchlist_items', options: { count: 'exact', head: true }, filters: { user_id: 'u5', is_active: true } }]);
    });

    it('leaves out what it could not read, never a "no"', async () => {
      rowsClient({ watchlist_items: new Error('timeout') });
      const body = await (await GET()).json();
      expect(body).toMatchObject({ authenticated: true });
      expect(body).not.toHaveProperty('watches');
    });
  });
});
