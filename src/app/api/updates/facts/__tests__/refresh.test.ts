/**
 * The one rewrite of the newest read after the final day's volume is revised: facts route asks, publish route
 * accepts, once. Both routes run against one in-memory store.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionFacts } from '@/lib/updates/facts';
import type { PublishedRead } from '@/lib/updates/store';
import { signatureHeader, SIGNATURE_HEADER } from '@/lib/updates/publish-auth';

const state = vi.hoisted(() => ({
  computed: null as unknown,
  computes: 0,
  markFails: 0,
  keys: new Map<string, unknown>(),
}));

vi.mock('@/lib/ratelimit', () => ({ rateLimitShared: async () => ({ allowed: true, remaining: 19, retryAfterSec: 0 }) }));
vi.mock('@/lib/updates/facts', async () => ({
  ...(await vi.importActual<typeof import('@/lib/updates/facts')>('@/lib/updates/facts')),
  currentSession: async () => '2026-12-18',
  computeSessionFacts: async () => {
    state.computes += 1;
    return state.computed;
  },
}));
vi.mock('@/lib/updates/store', async () => {
  const actual = await vi.importActual<typeof import('@/lib/updates/store')>('@/lib/updates/store');
  const load = (kind: string) => async (session: string) => state.keys.get(`${kind}:${session}`) ?? null;
  const save = (kind: string) => async (value: { session: string }) => void state.keys.set(`${kind}:${value.session}`, value);
  return {
    ...actual,
    updatesAvailable: () => true,
    tryLock: async () => true,
    loadFacts: load('facts'),
    saveFacts: save('facts'),
    loadFinalFacts: load('final'),
    saveFinalFacts: save('final'),
    loadRead: load('read'),
    saveRead: save('read'),
    loadRefreshed: load('done'),
    markRefreshed: async (session: string) => {
      if (state.markFails-- > 0) throw new Error('store down');
      state.keys.set(`done:${session}`, true);
    },
  };
});

import { GET } from '../route';
import { POST } from '../../publish/route';

const SESSION = '2026-12-18';
const SECRET = 'test-publish-secret-that-is-long-enough';
const facts = (score: number, ratio: number, hash: string): SessionFacts => ({
  session: SESSION,
  listed: 1,
  computedAt: '2026-12-18T22:37:00.000Z',
  hash: hash.repeat(64),
  rows: [
    {
      symbol: 'GTLB',
      category: 'software',
      stock_signals: [{ candle_time: '2026-12-18T21:00:00.000Z', signal_score: score, signal_status: 'strong_setup', volume_ratio: ratio }],
      stock_candles: [{ candle_time: '2026-12-18T21:00:00.000Z', close: 51.44 }],
    } as unknown as SessionFacts['rows'][number],
  ],
});
const FIRST = '2026-12-18T22:37:58.000Z';

const ask = async () => (await GET(new NextRequest('http://localhost/api/updates/facts'))).json();
async function publish(factsHash: string) {
  const body = JSON.stringify({ kind: 'market_read', session: SESSION, factsHash, sheet: 'GTLB 80', figures: [{ title: 'Session', lines: ['GTLB 80'] }], prose: null, writer: null });
  const headers = { [SIGNATURE_HEADER]: signatureHeader(SECRET, Math.floor(Date.now() / 1000), body) };
  return (await POST(new NextRequest('http://localhost/api/updates/publish', { method: 'POST', body, headers }))).json();
}
const read = () => state.keys.get(`read:${SESSION}`) as PublishedRead;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-19T09:05:00Z'));
  vi.stubEnv('UPDATES_PUBLISH_SECRET', SECRET);
  state.keys.clear();
  state.computes = 0;
  state.markFails = 0;
  state.keys.set(`facts:${SESSION}`, facts(75, 0.999, 'a'));
  state.keys.set(`read:${SESSION}`, { kind: 'market_read', session: SESSION, factsHash: 'a'.repeat(64), publishedAt: FIRST, figures: [], prose: null, proseNote: null, writer: null });
  state.computed = { ok: true, facts: facts(80, 1.008, 'b') };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('the one rewrite from the final volume', () => {
  it('republishes once when a revised volume moves a score, keeping the first publish time', async () => {
    const asked = await ask();
    expect(asked).toMatchObject({ refresh: true, published: true, hash: 'b'.repeat(64) });
    // Until the new read is in, the served facts and read are untouched.
    expect((state.keys.get(`facts:${SESSION}`) as SessionFacts).hash).toBe('a'.repeat(64));
    expect(await publish(asked.hash)).toMatchObject({ ok: true });
    expect(read()).toMatchObject({ publishedAt: FIRST, updatedAt: '2026-12-19T09:05:00.000Z', factsHash: 'b'.repeat(64) });
    expect((state.keys.get(`facts:${SESSION}`) as SessionFacts).rows[0]!.stock_signals[0]!.signal_score).toBe(80);
  });

  it('does nothing on a second run', async () => {
    await publish((await ask()).hash);
    const after = read();
    state.computed = { ok: true, facts: facts(75, 0.99, 'c') };
    expect(await ask()).not.toHaveProperty('refresh');
    expect(await publish('b'.repeat(64))).toMatchObject({ already: true });
    expect([read(), state.computes]).toEqual([after, 1]);
  });

  it('does not write the read a second time when only the done mark failed', async () => {
    state.markFails = 1;
    expect(await publish((await ask()).hash)).toMatchObject({ ok: false });
    const after = read();
    expect(after.updatedAt).toBe('2026-12-19T09:05:00.000Z');
    vi.setSystemTime(new Date('2026-12-19T15:05:00Z'));
    expect(await ask()).not.toHaveProperty('refresh');
    expect(state.keys.get(`done:${SESSION}`)).toBe(true);
    expect(read()).toEqual(after);
  });

  it('tries later while a name still has prices read before the volume settled', async () => {
    state.computed = { ok: true, facts: facts(75, 0.999, 'a'), early: ['GTLB'] };
    expect(await ask()).not.toHaveProperty('refresh');
    expect(state.keys.has(`done:${SESSION}`)).toBe(false);
  });

  it('does nothing when the hash has not changed, and does not look again', async () => {
    state.computed = { ok: true, facts: facts(75, 0.999, 'a') };
    expect(await ask()).not.toHaveProperty('refresh');
    expect(await ask()).not.toHaveProperty('refresh');
    expect([state.computes, read().updatedAt]).toEqual([1, undefined]);
  });

  it('waits for the volume to settle: not an hour after the close', async () => {
    vi.setSystemTime(new Date('2026-12-18T23:35:00Z'));
    expect(await ask()).not.toHaveProperty('refresh');
    expect(state.computes).toBe(0);
  });
});
