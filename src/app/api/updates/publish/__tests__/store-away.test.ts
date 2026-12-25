/**
 * POST /api/updates/publish with the shared store away. On 25 Dec 2026 nothing could be published: the
 * route checks a read against facts held in the store that was not answering. It now checks against the
 * database's copy of those facts and publishes to the database's copy of the read. Pins that the check
 * itself is never dropped: with no saved facts, or other facts, the read is refused as before.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import vector from '../../../../../../contracts/updates/signature-vector.json';
import { SIGNATURE_HEADER, signatureHeader } from '@/lib/updates/publish-auth';
import type { PublishedRead } from '@/lib/updates/store';

const SESSION = '2026-12-23';
const HASH = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);

const fakes = vi.hoisted(() => ({
  /** 'away' refuses every command; 'saving' answers reads and refuses the save. */
  store: 'ok' as 'ok' | 'away' | 'saving',
  storeFacts: new Map<string, { session: string; hash: string }>(),
  storeReads: new Map<string, unknown>(),
  savedFacts: new Map<string, { session: string; hash: string } | 'unreadable'>(),
  savedReads: new Map<string, unknown>(),
  copySaves: true,
  order: [] as string[],
}));

vi.mock('@/lib/updates/store', async () => {
  const actual = await vi.importActual<typeof import('@/lib/updates/store')>('@/lib/updates/store');
  const reading = () => {
    if (fakes.store === 'away') throw new Error('upstash 429');
  };
  return {
    ...actual,
    updatesAvailable: () => true,
    loadFacts: async (session: string) => (reading(), fakes.storeFacts.get(session) ?? null),
    loadFinalFacts: async () => (reading(), null),
    loadRefreshed: async () => (reading(), false),
    loadRead: async (session: string) => (reading(), fakes.storeReads.get(session) ?? null),
    saveRead: async (read: PublishedRead) => {
      if (fakes.store !== 'ok') throw new Error('upstash 429');
      fakes.order.push('store read');
      fakes.storeReads.set(read.session, read);
    },
  };
});
vi.mock('@/lib/updates/saved-facts', () => ({
  loadFactsCopy: async (session: string) => fakes.savedFacts.get(session) ?? null,
  savedFacts: async (session: string) => {
    const kept = fakes.savedFacts.get(session) ?? null;
    return kept === 'unreadable' ? null : kept;
  },
  loadSavedReadFor: async (session: string) => fakes.savedReads.get(session) ?? null,
  saveFactsCopy: async (facts: { session: string; hash: string }, options: { replace?: boolean }) => {
    fakes.order.push(`facts copy ${facts.hash === HASH ? 'quoted' : 'other'}${options.replace ? ' replacing' : ''}`);
    return fakes.copySaves;
  },
}));
vi.mock('@/lib/updates/saved-read', () => ({
  saveReadCopy: async (read: PublishedRead) => {
    fakes.order.push('read copy');
    if (fakes.copySaves) fakes.savedReads.set(read.session, read);
    return fakes.copySaves;
  },
}));

import { POST } from '../route';

function post(overrides: Record<string, unknown> = {}): Promise<Response> {
  const raw = JSON.stringify({
    kind: 'market_read', session: SESSION, factsHash: HASH, sheet: 'Setups: 7 (strong 2, watchlist 5), down from 9 at the prior close.',
    figures: [{ title: 'Session', lines: ['7 setups, down from 9'] }], prose: null, proseNote: null, writer: null, ...overrides,
  });
  const headers = new Headers({ 'content-type': 'application/json', [SIGNATURE_HEADER]: signatureHeader(vector.secret, Math.floor(Date.now() / 1000), raw) });
  return POST(new NextRequest('http://localhost/api/updates/publish', { method: 'POST', body: raw, headers }));
}

beforeEach(() => {
  vi.stubEnv('UPDATES_PUBLISH_SECRET', vector.secret);
  fakes.store = 'away';
  fakes.storeFacts.clear();
  fakes.storeReads.clear();
  fakes.savedFacts.clear();
  fakes.savedReads.clear();
  fakes.copySaves = true;
  fakes.order.length = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe('publishing a market read with the shared store away', () => {
  it("is checked against the database's facts and published to the database's copy", async () => {
    fakes.savedFacts.set(SESSION, { session: SESSION, hash: HASH });
    const response = await post();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, session: SESSION, prose: false, rehearsal: false, savedOnly: true });
    expect(fakes.savedReads.get(SESSION)).toMatchObject({ kind: 'market_read', session: SESSION, factsHash: HASH });
    // The facts first, so the saved read always has figures to draw. The store is never written.
    expect(fakes.order).toEqual(['facts copy quoted replacing', 'read copy']);
  });

  it('is refused when the read was not written from the facts the database holds', async () => {
    fakes.savedFacts.set(SESSION, { session: SESSION, hash: OTHER });
    const response = await post();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ ok: false, reason: 'facts_mismatch' });
    expect(fakes.order).toEqual([]);
  });

  it('is refused, as it always was, when the database has no facts or cannot say', async () => {
    expect((await post()).status).toBe(500);
    fakes.savedFacts.set(SESSION, 'unreadable');
    expect((await post()).status).toBe(500);
    expect(fakes.order).toEqual([]);
  });

  it('changes nothing for a session whose read is already in the database', async () => {
    fakes.savedFacts.set(SESSION, { session: SESSION, hash: HASH });
    fakes.savedReads.set(SESSION, { kind: 'market_read', session: SESSION });
    expect(await (await post()).json()).toEqual({ ok: true, session: SESSION, already: true });
    expect(fakes.order).toEqual([]);
  });

  it('is not published when the copy could not be saved either: it is stored nowhere', async () => {
    fakes.savedFacts.set(SESSION, { session: SESSION, hash: HASH });
    fakes.copySaves = false;
    expect((await post()).status).toBe(500);
  });

  it('still reaches the database when the store stops answering between the check and the save', async () => {
    fakes.store = 'saving';
    fakes.storeFacts.set(SESSION, { session: SESSION, hash: HASH });
    const response = await post();
    expect(await response.json()).toMatchObject({ ok: true, savedOnly: true });
    expect(fakes.savedReads.has(SESSION)).toBe(true);
    expect(fakes.storeReads.has(SESSION)).toBe(false);
  });
});

describe('publishing a market read with the store answering', () => {
  beforeEach(() => {
    fakes.store = 'ok';
  });

  it('stores the read first, then keeps its facts and the read in the database', async () => {
    fakes.storeFacts.set(SESSION, { session: SESSION, hash: HASH });
    const response = await post();
    expect(await response.json()).toEqual({ ok: true, session: SESSION, prose: false, rehearsal: false });
    expect(fakes.order).toEqual(['store read', 'facts copy quoted replacing', 'read copy']);
  });

  it('never fails the publish when the database saves nothing', async () => {
    fakes.storeFacts.set(SESSION, { session: SESSION, hash: HASH });
    fakes.copySaves = false;
    expect((await post()).status).toBe(200);
    expect(fakes.storeReads.has(SESSION)).toBe(true);
  });

  it("checks against the database's facts when the store answers and holds none for the session", async () => {
    fakes.savedFacts.set(SESSION, { session: SESSION, hash: HASH });
    expect((await post()).status).toBe(200);
    expect((await post({ session: '2026-12-22' })).status).toBe(409);
  });
});
