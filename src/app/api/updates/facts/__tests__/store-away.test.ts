/**
 * GET /api/updates/facts with the shared store away, and after it comes back. The writer starts from
 * this route, so on 25 Dec 2026 a store that did not answer stopped every read. Pins that the database
 * then serves the session's facts, saved once (first one wins), that a database that cannot say is
 * never taken for "no facts yet", and that when the store answers again it is given what the database
 * holds, so the two never serve different facts for one session.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublishedRead } from '@/lib/updates/store';

type Facts = { session: string; hash: string; rows: unknown[]; listed: number; computedAt: string };
const SESSION = '2026-12-23';
const facts = (hash: string, session = SESSION): Facts => ({ session, hash, rows: [], listed: 99, computedAt: `${session}T22:01:00Z` });
const read = (factsHash: string): PublishedRead => ({ kind: 'market_read', session: SESSION, factsHash, publishedAt: `${SESSION}T22:03:00Z`, figures: [], prose: null, proseNote: null, writer: null });

const state = vi.hoisted(() => ({
  away: true,
  computeCalls: 0,
  computed: null as unknown,
  storeFacts: new Map<string, unknown>(),
  storeReads: new Map<string, unknown>(),
  db: 'ok' as 'ok' | 'unreadable' | 'refuses',
  /** The database can be read but keeps nothing new. */
  readOnly: false,
  saveCalls: 0,
  dbFacts: new Map<string, unknown>(),
  dbReads: new Map<string, unknown>(),
}));

vi.mock('@/lib/ratelimit', () => ({ rateLimitShared: async () => ({ allowed: true, remaining: 19, retryAfterSec: 0 }) }));
vi.mock('@/lib/updates/facts', () => ({
  currentSession: async () => '2026-12-23',
  computeSessionFacts: async () => {
    state.computeCalls += 1;
    return typeof state.computed === 'function' ? (state.computed as () => unknown)() : state.computed;
  },
}));
vi.mock('@/lib/updates/store', async () => {
  const actual = await vi.importActual<typeof import('@/lib/updates/store')>('@/lib/updates/store');
  const answer = () => {
    if (state.away) throw new Error('upstash 429');
  };
  return {
    ...actual,
    updatesAvailable: () => true,
    loadFacts: async (session: string) => (answer(), state.storeFacts.get(session) ?? null),
    saveFacts: async (kept: { session: string }) => (answer(), void state.storeFacts.set(kept.session, kept)),
    loadRead: async (session: string) => (answer(), state.storeReads.get(session) ?? null),
    saveRead: async (kept: { session: string }) => (answer(), void state.storeReads.set(kept.session, kept)),
    loadRefreshed: async () => true,
    tryLock: async () => (answer(), true),
  };
});
vi.mock('@/lib/updates/saved-facts', () => {
  const load = async (session: string) => (state.db === 'ok' ? (state.dbFacts.get(session) ?? null) : 'unreadable');
  return {
    loadFactsCopy: load,
    savedFacts: async (session: string) => {
      const kept = await load(session);
      return kept === 'unreadable' ? null : kept;
    },
    loadSavedReadFor: async (session: string) => (state.db === 'ok' ? (state.dbReads.get(session) ?? null) : null),
    // First one wins, as the table does.
    saveFactsCopy: async (kept: { session: string }) => {
      state.saveCalls += 1;
      if (state.db !== 'ok' || state.readOnly) return false;
      if (!state.dbFacts.has(kept.session)) state.dbFacts.set(kept.session, kept);
      return true;
    },
  };
});

import { GET } from '../route';

const get = (query = '') => GET(new NextRequest(`http://localhost/api/updates/facts${query}`));

beforeEach(() => {
  state.away = true;
  state.computeCalls = 0;
  state.computed = { ok: true, facts: facts('computed') };
  state.db = 'ok';
  state.readOnly = false;
  state.saveCalls = 0;
  for (const kept of [state.storeFacts, state.storeReads, state.dbFacts, state.dbReads]) kept.clear();
});

describe('the facts with the shared store away', () => {
  it("are the database's, with no new computation", async () => {
    state.dbFacts.set(SESSION, facts('saved'));
    const response = await get();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, published: false, session: SESSION, hash: 'saved' });
    expect(state.computeCalls).toBe(0);
  });

  it('are computed and saved once when the database has none, and stay the same on the next ask', async () => {
    expect(await (await get()).json()).toMatchObject({ ok: true, hash: 'computed' });
    state.computed = { ok: true, facts: facts('computed again') };
    expect(await (await get()).json()).toMatchObject({ ok: true, hash: 'computed' });
    expect(state.computeCalls).toBe(1);
  });

  it('are the ones saved first when another server saved while this one computed', async () => {
    // The database had none when this server looked, so it computed; the other server's save lands meanwhile.
    state.computed = () => {
      state.dbFacts.set(SESSION, facts('the other server'));
      return { ok: true, facts: facts('this server') };
    };
    expect(await (await get()).json()).toMatchObject({ ok: true, hash: 'the other server' });
    expect(state.computeCalls).toBe(1);
  });

  it('never computes when the database cannot say what it holds, and answers as before', async () => {
    state.db = 'unreadable';
    const response = await get();
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ ok: false, reason: 'error' });
    expect(state.computeCalls).toBe(0);
  });

  it('passes on a computation that could not be made', async () => {
    state.computed = { ok: false, reason: 'thin', covered: 40, listed: 99 };
    const response = await get();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, reason: 'thin', covered: 40, listed: 99 });
  });

  it('says a session is published when its read is in the database', async () => {
    state.dbFacts.set(SESSION, facts('saved'));
    state.dbReads.set(SESSION, read('saved'));
    expect(await (await get()).json()).toMatchObject({ published: true, hash: 'saved' });
    // No rewrite from the final volume is offered while the store is away.
    expect(await (await get()).json()).not.toHaveProperty('refresh');
  });

  it('serves an earlier session from the database, or says it cannot', async () => {
    state.dbFacts.set('2026-12-22', facts('tuesday', '2026-12-22'));
    expect(await (await get('?session=2026-12-22')).json()).toMatchObject({ ok: true, published: false, session: '2026-12-22', hash: 'tuesday' });
    expect((await get('?session=2026-12-21')).status).toBe(500);
  });
});

describe('the facts once the store answers again', () => {
  beforeEach(() => {
    state.away = false;
  });

  it("are the database's, put back into the store: no second set is computed for the session", async () => {
    state.dbFacts.set(SESSION, facts('served while away'));
    expect(await (await get()).json()).toMatchObject({ ok: true, published: false, hash: 'served while away' });
    expect(state.storeFacts.get(SESSION)).toMatchObject({ hash: 'served while away' });
    expect(state.computeCalls).toBe(0);
  });

  it('puts a read published while it was away back into the store, with the facts it quotes', async () => {
    state.storeFacts.set(SESSION, facts('before the outage'));
    state.dbFacts.set(SESSION, facts('served while away'));
    state.dbReads.set(SESSION, read('served while away'));
    expect(await (await get()).json()).toMatchObject({ ok: true, published: true, hash: 'served while away' });
    expect(state.storeReads.get(SESSION)).toMatchObject({ factsHash: 'served while away' });
    expect(state.storeFacts.get(SESSION)).toMatchObject({ hash: 'served while away' });
  });

  it('leaves the store alone when the saved read quotes facts the database no longer holds', async () => {
    state.storeFacts.set(SESSION, facts('in the store'));
    state.dbReads.set(SESSION, read('lost'));
    expect(await (await get()).json()).toMatchObject({ published: false, hash: 'in the store' });
    expect(state.storeReads.has(SESSION)).toBe(false);
  });

  it('keeps a copy in the database when it first computes a session', async () => {
    expect(await (await get()).json()).toMatchObject({ ok: true, hash: 'computed' });
    expect(state.dbFacts.get(SESSION)).toMatchObject({ hash: 'computed' });
    expect(state.storeFacts.get(SESSION)).toMatchObject({ hash: 'computed' });
  });
});

describe('what was worked out with the store away', () => {
  // Each test starts an hour after the one before, so nothing held in one is still held in the next.
  let clock = Date.parse('2030-01-01T00:00:00Z');
  const pass = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);
  beforeEach(() => {
    clock += 60 * 60_000;
    vi.useFakeTimers({ toFake: ['Date'], now: clock });
  });
  afterEach(() => vi.useRealTimers());

  it('is saved again on the next ask when the first save fails, with no new computation', async () => {
    state.readOnly = true;
    expect((await get()).status).toBe(500);
    pass(1);
    expect((await get()).status).toBe(500);
    expect([state.computeCalls, state.saveCalls]).toEqual([1, 2]);

    state.readOnly = false;
    state.computed = { ok: true, facts: facts('computed again') };
    pass(1);
    expect(await (await get()).json()).toMatchObject({ ok: true, session: SESSION, hash: 'computed' });
    expect(state.computeCalls).toBe(1);
  });

  it('is worked out afresh once five minutes have passed', async () => {
    state.readOnly = true;
    await get();
    pass(4);
    await get();
    expect(state.computeCalls).toBe(1);
    pass(2);
    await get();
    expect(state.computeCalls).toBe(2);
  });

  it('gives the same answer for five minutes when too few names had a price', async () => {
    state.computed = { ok: false, reason: 'thin', covered: 40, listed: 99 };
    for (let ask = 0; ask < 2; ask += 1) expect(await (await get()).json()).toEqual({ ok: false, reason: 'thin', covered: 40, listed: 99 });
    expect(state.computeCalls).toBe(1);
    state.computed = { ok: true, facts: facts('enough names') };
    pass(6);
    expect(await (await get()).json()).toMatchObject({ ok: true, hash: 'enough names' });
  });

  it('is used again when the names agreed on an earlier session than the one asked for', async () => {
    state.computed = { ok: true, facts: facts('tuesday', '2026-12-22') };
    for (let ask = 0; ask < 2; ask += 1) expect(await (await get()).json()).toMatchObject({ ok: true, session: '2026-12-22', hash: 'tuesday' });
    expect(state.computeCalls).toBe(1);
  });

  it('is one computation for everyone who asks while it runs', async () => {
    let finish: (value: unknown) => void = () => {};
    state.computed = () => new Promise((resolve) => (finish = resolve));
    const asked = [get(), get(), get()];
    await vi.waitFor(() => expect(state.computeCalls).toBe(1));
    finish({ ok: true, facts: facts('for all three') });
    for (const response of await Promise.all(asked)) expect(await response.json()).toMatchObject({ ok: true, hash: 'for all three' });
    expect(state.computeCalls).toBe(1);
  });
});
