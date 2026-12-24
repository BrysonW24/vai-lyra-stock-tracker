import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildWorldSnapshot, type DailyBars, type InstrumentMove } from '@/lib/world/compute';
import type { DeliveryRecord } from '@/lib/notifications/types';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { sendCircleRead, type BroadcastIo } from '../broadcast';
import { durableReadClaims } from '../read-claims';
import type { NoteWriter } from '../reads';
import { CircleStore, type CircleMember } from '../store';
import { fakeRedis } from './fake-redis';

// Absolute instants only. 09:00 in Sydney (AEDT) on Wed 18 Nov 2026; the retry firing is 09:30.
const NOW_MS = Date.parse('2026-11-17T22:00:00Z');
const RETRY_MS = NOW_MS + 30 * 60_000;
const TTL = 3 * 86_400;

type Row = { claim_hash: string; state: string; claimed_at?: string };

/** The read_claims table: a primary key on claim_hash, and the three calls the keeper makes. */
function claimsTable(mode: 'ok' | 'missing' | 'down' | 'down_on_update' = 'ok') {
  const rows = new Map<string, Row>();
  const calls: string[] = [];
  const fault = { code: mode === 'missing' ? '42P01' : '57014' };
  const client: SupabaseLike = {
    from: (table: string) => {
      if (table !== 'read_claims') throw new Error(`unexpected table ${table}`);
      return {
        insert: async (row: Row) => {
          calls.push('insert');
          if (mode === 'missing' || mode === 'down') return { error: fault };
          if (rows.has(row.claim_hash)) return { error: { code: '23505' } };
          rows.set(row.claim_hash, { ...row });
          return { error: null };
        },
        upsert: async (row: Row) => {
          calls.push('upsert');
          if (mode !== 'ok') return { error: fault };
          rows.set(row.claim_hash, { ...row });
          return { error: null };
        },
        update: (change: Partial<Row>) => {
          const filters: Array<(row: Row) => boolean> = [];
          const run = () => {
            calls.push('update');
            if (mode !== 'ok') return { data: null, error: fault };
            const hit = [...rows.values()].filter((row) => filters.every((filter) => filter(row)));
            for (const row of hit) Object.assign(row, change);
            return { data: hit.map((row) => ({ claim_hash: row.claim_hash })), error: null };
          };
          const query = {
            eq: (column: keyof Row, value: string) => (filters.push((row) => row[column] === value), query),
            select: () => query,
            then: (resolve: (value: ReturnType<typeof run>) => unknown) => resolve(run()),
          };
          return query;
        },
      };
    },
  };
  return { client, rows, calls };
}

function keeper(mode: Parameters<typeof claimsTable>[0] = 'ok') {
  const cache = fakeRedis();
  const store = new CircleStore(cache.redis);
  const table = claimsTable(mode);
  /** The cache sheds every claim key, and keeps everything without an expiry. */
  const loseClaims = async () => {
    for (const command of [...cache.commands]) {
      const key = String(command[1]);
      if (command[0] === 'SET' && key.includes('once:')) await cache.redis(['DEL', key]);
    }
  };
  return { store, ...table, claims: durableReadClaims(store, table.client), loseClaims };
}

describe('a read claim kept in the database as well as the cache', () => {
  it('gives a claim once', async () => {
    const k = keeper();
    expect(await k.claims.claimOnce('read:m1:1001', TTL)).toBe(true);
    expect(await k.claims.claimOnce('read:m1:1001', TTL)).toBe(false);
    expect(await k.claims.claimOnce('read:m1:1002', TTL)).toBe(true);
  });

  it('still refuses a second claim after the cache has lost its claim keys', async () => {
    const k = keeper();
    expect(await k.claims.claimOnce('read:m1:1001', TTL)).toBe(true);
    await k.loseClaims();
    expect(await k.store.isClaimed('read:m1:1001')).toBe(false);
    expect(await k.claims.claimOnce('read:m1:1001', TTL)).toBe(false);
  });

  it('answers from the cache alone while the cache key is there', async () => {
    const k = keeper();
    await k.claims.claimOnce('read:m1:1001', TTL);
    const before = k.calls.length;
    expect(await k.claims.claimOnce('read:m1:1001', TTL)).toBe(false);
    expect(k.calls.length).toBe(before);
  });

  it('lets a claim that was given back be taken again, once, with or without the cache', async () => {
    const k = keeper();
    await k.claims.claimOnce('read:m1:1001', TTL);
    await k.claims.releaseOnce('read:m1:1001');
    expect(await k.claims.claimOnce('read:m1:1001', TTL)).toBe(true);
    await k.loseClaims();
    expect(await k.claims.claimOnce('read:m1:1001', TTL)).toBe(false);
  });

  it('keeps a forced re-send claimed for the firings after it, even if the cache then loses it', async () => {
    const k = keeper();
    await k.claims.holdOnce('read:m1:1001', TTL);
    await k.loseClaims();
    expect(await k.claims.claimOnce('read:m1:1001', TTL)).toBe(false);
  });

  it('stores a hash and a state, and nothing of the key', async () => {
    const k = keeper();
    await k.claims.claimOnce('account-read:morning:2026-11-18:5550001', TTL);
    const [row] = [...k.rows.values()];
    expect(Object.keys(row!).sort()).toEqual(['claim_hash', 'state']);
    expect(row!.claim_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain('5550001');
  });

  it.each(['missing', 'down'] as const)('decides by the cache alone, as before, when the table is %s', async (mode) => {
    const k = keeper(mode);
    expect(await k.claims.claimOnce('read:m1:1001', TTL)).toBe(true);
    expect(await k.claims.claimOnce('read:m1:1001', TTL)).toBe(false);
    await k.claims.releaseOnce('read:m1:1001');
    expect(await k.claims.claimOnce('read:m1:1001', TTL)).toBe(true);
  });

  it('is the cache itself when there is no database', async () => {
    const store = new CircleStore(fakeRedis().redis);
    expect(durableReadClaims(store, null)).toBe(store);
  });
});

// --- the friends read itself ---------------------------------------------------------------------

function board() {
  const start = Date.parse('2026-07-01T01:00:00Z') / 1000;
  const series: DailyBars = { closes: [...Array.from({ length: 69 }, () => 100), 97], times: Array.from({ length: 70 }, (_, i) => start + i * 86_400), timezone: 'Asia/Tokyo', period: null };
  const map = new Map<string, DailyBars>();
  for (const symbol of ['^N225', '^KS11', '^HSI', '000001.SS', '^TWII', '2330.TW', '005930.KS', '000660.KS', '8035.T', '6857.T', '0700.HK', '^STOXX', '^GDAXI', '^FTSE', 'ASML.AS', 'SAP.DE', '^GSPC', '^NDX', '^SOX', '^AXJO']) map.set(symbol, series);
  return buildWorldSnapshot(map, NOW_MS);
}

const friend = (chatId: string): CircleMember => ({ chatId, name: `Friend ${chatId}`, role: 'member', joinedAt: '2026-11-01T00:00:00Z', topics: [], capTiers: [], holdings: [], reads: { morning: true, evening: true }, paused: false });
const noWriter: NoteWriter = { ready: () => false, write: async () => null };

function friendsRead(k: ReturnType<typeof keeper>, durable: boolean, outcome: (chatId: string) => DeliveryRecord = () => ({ status: 'sent' }) as DeliveryRecord) {
  const sent: string[] = [];
  const moves = board().moves;
  const io: BroadcastIo = {
    store: k.store,
    claims: durable ? k.claims : undefined,
    send: async (chatId) => {
      sent.push(chatId);
      return outcome(chatId);
    },
    snapshot: async () => board(),
    headlines: async () => [],
    ipos: async () => [],
    holdings: async (symbols) => symbols.map((symbol): InstrumentMove => ({ ...moves[0]!, symbol, label: symbol })),
    writer: noWriter,
    circleOn: true,
    groupChatId: null,
    updatesUrl: null,
  };
  return { io, sent };
}

describe('the friends read when the cache loses its claims between two firings', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('sent everyone a second copy with the cache alone (the fault)', async () => {
    const k = keeper();
    await k.store.saveMember(friend('1001'));
    await k.store.saveMember(friend('1002'));
    const read = friendsRead(k, false);
    await sendCircleRead('morning', NOW_MS, read.io);
    await k.loseClaims();
    await sendCircleRead('morning', RETRY_MS, read.io);
    expect(read.sent).toEqual(['1001', '1002', '1001', '1002']);
  });

  it('sends nobody a second copy once the claim is also a database row', async () => {
    const k = keeper();
    await k.store.saveMember(friend('1001'));
    await k.store.saveMember(friend('1002'));
    const read = friendsRead(k, true);
    await sendCircleRead('morning', NOW_MS, read.io);
    await k.loseClaims();
    const second = await sendCircleRead('morning', RETRY_MS, read.io);
    expect(read.sent).toEqual(['1001', '1002']);
    expect(second).toMatchObject({ delivered: 0, skipped: 2, failed: 0 });
  });

  it('still retries the one copy that failed, and only that one, after the cache loses its claims', async () => {
    const k = keeper();
    await k.store.saveMember(friend('1001'));
    await k.store.saveMember(friend('1002'));
    let failing = true;
    const read = friendsRead(k, true, (chatId) => (chatId === '1002' && failing ? { status: 'failed', errorMessage: 'telegram 429: Too Many Requests: retry after 5' } : { status: 'sent' }) as DeliveryRecord);
    await sendCircleRead('morning', NOW_MS, read.io);
    failing = false;
    await k.loseClaims();
    await sendCircleRead('morning', RETRY_MS, read.io);
    expect(read.sent).toEqual(['1001', '1002', '1002']);
  });

  it('does not send again a copy that may have arrived, when delivery recovery is on', async () => {
    vi.stubEnv('DELIVERY_RECOVERY', 'on');
    const k = keeper();
    await k.store.saveMember(friend('1001'));
    const read = friendsRead(k, true, () => ({ status: 'failed', errorMessage: 'telegram sendMessage timed out after 8000ms' }) as DeliveryRecord);
    await sendCircleRead('morning', NOW_MS, read.io);
    await k.loseClaims();
    await sendCircleRead('morning', RETRY_MS, read.io);
    expect(read.sent).toEqual(['1001']);
  });
});
