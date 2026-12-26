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
  dashboard: async (): Promise<unknown> => null,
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

vi.mock('@/lib/data', () => ({ getDashboardData: () => hoisted.dashboard() }));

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
    hoisted.dashboard = async () => null;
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
      account: 'u1',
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
        account: user.id,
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
    const small = smallCompanies()[0]!.symbol;
    const rows = (...symbols: string[]) => symbols.map((symbol) => ({ symbol }));
    /** The dashboard read, in Production's shape: AMD and MSFT have figures, a small company and a sample row do not. */
    const read = (more: object = {}) => async () => ({
      mode: 'supabase', unavailable: false, portfolio: [], watchlist: [],
      signals: [{ symbol: 'AMD', close: 216 }, { symbol: 'MSFT', close: 480 }, { symbol: 'NVDA', close: 182, sample: true }], ...more,
    });
    const body = async () => (await GET()).json();

    it('says so to anyone, with the names that have figures, and nothing before then', async () => {
      hoisted.freePool = true;
      hoisted.dashboard = vi.fn(read({ portfolio: rows('AMD'), watchlist: rows('MSFT') }));
      expect(await body()).toEqual({ hostedAvailable: true, freeAvailable: true, authenticated: false });
      expect(hoisted.dashboard).not.toHaveBeenCalled();
      hoisted.daySpent = true;
      // A caller who is not signed in is told nothing of a book.
      expect(await body()).toEqual({ hostedAvailable: true, freeAvailable: true, freeUsedUp: true, scanned: ['AMD', 'MSFT'], authenticated: false });
    });

    it('says nothing of it where there are no free answers to spend', async () => {
      hoisted.daySpent = true;
      expect(await body()).not.toHaveProperty('freeUsedUp');
    });

    it('names a watched stock that has figures, never a small company, and whether they hold one that has', async () => {
      hoisted.freePool = true;
      hoisted.daySpent = true;
      hoisted.client = signedInClient({ id: 'u6' }, null);
      hoisted.dashboard = read({ watchlist: rows(small, 'MSFT'), portfolio: rows(small, 'AMD') });
      expect(await body()).toMatchObject({ freeUsedUp: true, watched: 'MSFT', holds: true });
      hoisted.dashboard = read({ watchlist: rows(small), portfolio: rows(small) });
      const onlySmall = await body();
      expect(onlySmall).toMatchObject({ freeUsedUp: true, holds: false });
      expect(onlySmall).not.toHaveProperty('watched');
    });

    it('never takes the example book for the reader\'s own', async () => {
      hoisted.freePool = true;
      hoisted.daySpent = true;
      hoisted.client = signedInClient({ id: 'u6' }, null);
      hoisted.dashboard = read({ lookAround: true, watchlist: rows('MSFT'), portfolio: rows('AMD') });
      const found = await body();
      expect(found).toMatchObject({ freeUsedUp: true, scanned: ['AMD', 'MSFT'] });
      expect(found).not.toHaveProperty('watched');
      expect(found).not.toHaveProperty('holds');
    });

    it('leaves the names out when the scan could not be read, or is only an example', async () => {
      hoisted.freePool = true;
      hoisted.daySpent = true;
      for (const dashboard of [read({ unavailable: true }), read({ mode: 'demo' }), async () => { throw new Error('timeout'); }]) {
        hoisted.dashboard = dashboard;
        expect(await body()).toEqual({ hostedAvailable: true, freeAvailable: true, freeUsedUp: true, authenticated: false });
      }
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
