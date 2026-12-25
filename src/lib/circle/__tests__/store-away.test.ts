import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseLike } from '@/lib/subscribe-store';

const cache = vi.hoisted(() => ({ configured: true, command: vi.fn() }));
vi.mock('@/lib/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/cache')>()),
  sharedStoreConfigured: () => cache.configured,
  upstashCommand: cache.command,
}));

import { CircleStoreUnavailable, CircleStoreUnreachable, upstashRedis } from '../store';
import { pageOnce, storeAwayAnswer, storeAwayKey } from '../store-away';

type Row = { claim_hash: string; state: string };

/** The read_claims table: a primary key on claim_hash. */
function claimsTable(mode: 'ok' | 'down' | 'throws' | 'never' = 'ok') {
  const rows = new Map<string, Row>();
  const client = {
    from: (table: string) => {
      if (table !== 'read_claims') throw new Error(`unexpected table ${table}`);
      return {
        insert: (row: Row) => {
          if (mode === 'never') return new Promise(() => {});
          if (mode === 'throws') return Promise.reject(new Error('network'));
          if (mode === 'down') return Promise.resolve({ error: { code: '57014' } });
          if (rows.has(row.claim_hash)) return Promise.resolve({ error: { code: '23505' } });
          rows.set(row.claim_hash, row);
          return Promise.resolve({ error: null });
        },
      };
    },
  } as unknown as SupabaseLike;
  return { client, rows };
}

beforeEach(() => {
  cache.configured = true;
  cache.command.mockReset();
});

describe('a shared store that does not answer', () => {
  it('is told apart from one that was never set up', async () => {
    cache.command.mockRejectedValue(new Error('upstash 503'));
    await expect(upstashRedis(['GET', 'k'])).rejects.toBeInstanceOf(CircleStoreUnreachable);
    cache.configured = false;
    await expect(upstashRedis(['GET', 'k'])).rejects.toBeInstanceOf(CircleStoreUnavailable);
  });

  it('still gives back what the store answered', async () => {
    cache.command.mockResolvedValue('1');
    expect(await upstashRedis(['GET', 'k'])).toBe('1');
  });
});

describe('the page for a read the store could not serve', () => {
  it('is one key per read, never per person', () => {
    expect(storeAwayKey({ kind: 'evening' }, '2026-12-25')).toBe('store-away:circle:evening:2026-12-25');
    expect(storeAwayKey({ kind: 'morning', audience: 'circle' }, '2026-12-25')).toBe('store-away:circle:morning:2026-12-25');
    expect(storeAwayKey({ kind: 'morning', audience: 'accounts' }, '2026-12-25')).toBe('store-away:accounts:2026-12-25');
    expect(storeAwayKey({ kind: 'evening', audience: 'accounts' }, '2026-12-25')).toBe('store-away:accounts:2026-12-25');
    expect(storeAwayKey({ kind: 'morning', audience: 'goal' }, '2026-12-25')).toBe('store-away:goal:2026-12-25');
  });

  it('goes out on the first firing of a read and not on the later ones', async () => {
    const { client, rows } = claimsTable();
    const evening = { kind: 'evening' as const };
    expect(await storeAwayAnswer(evening, '2026-12-25', client)).toEqual({ ok: false, reason: 'store_unreachable', page: true });
    expect(await storeAwayAnswer(evening, '2026-12-25', client)).toEqual({ ok: false, reason: 'store_unreachable', page: false });
    expect(await storeAwayAnswer(evening, '2026-12-25', client)).toEqual({ ok: false, reason: 'store_unreachable', page: false });
    expect(rows.size).toBe(1);
    // The row is a hash and a state: no read, no day, no person.
    expect([...rows.values()][0]).toEqual({ claim_hash: expect.stringMatching(/^[0-9a-f]{64}$/), state: 'held' });
  });

  it('goes out again for the next read', async () => {
    const { client } = claimsTable();
    await storeAwayAnswer({ kind: 'evening' }, '2026-12-25', client);
    expect((await storeAwayAnswer({ kind: 'morning' }, '2026-12-28', client)).page).toBe(true);
    expect((await storeAwayAnswer({ kind: 'evening' }, '2026-12-28', client)).page).toBe(true);
    expect((await storeAwayAnswer({ kind: 'evening', audience: 'accounts' }, '2026-12-25', client)).page).toBe(true);
  });

  it('goes out whenever the database cannot say whether it already did', async () => {
    expect(await pageOnce('k', null)).toBe(true);
    for (const mode of ['down', 'throws'] as const) {
      const { client } = claimsTable(mode);
      expect(await pageOnce('k', client)).toBe(true);
      expect(await pageOnce('k', client)).toBe(true);
    }
    expect(await pageOnce('k', claimsTable('never').client, 20)).toBe(true);
  });

  it('always goes out for a forced re-send, even after the read has paged, and it does not use up the page', async () => {
    const { client, rows } = claimsTable();
    const forced = { kind: 'evening' as const, force: true };
    expect((await storeAwayAnswer(forced, '2026-12-25', client)).page).toBe(true);
    expect(rows.size).toBe(0);
    expect((await storeAwayAnswer({ kind: 'evening' }, '2026-12-25', client)).page).toBe(true);
    expect((await storeAwayAnswer({ kind: 'evening' }, '2026-12-25', client)).page).toBe(false);
    // What someone tries after that first page: it must not come back quiet.
    expect((await storeAwayAnswer(forced, '2026-12-25', client)).page).toBe(true);
    expect(rows.size).toBe(1);
  });

  it('always goes out for a rehearsal, and a rehearsal does not use up the read\'s page', async () => {
    const { client, rows } = claimsTable();
    const rehearsal = { kind: 'evening' as const, rehearsal: true };
    expect((await storeAwayAnswer(rehearsal, '2026-12-25', client)).page).toBe(true);
    expect((await storeAwayAnswer(rehearsal, '2026-12-25', client)).page).toBe(true);
    expect(rows.size).toBe(0);
    expect((await storeAwayAnswer({ kind: 'evening' }, '2026-12-25', client)).page).toBe(true);
  });
});
