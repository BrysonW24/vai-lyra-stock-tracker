/**
 * POST /api/updates/publish also writes the database's copy of the read (migration 147), so the Updates
 * page has one to show on a day the shared store does not answer. The copy never decides a publish:
 * a refused copy still publishes, and a rehearsal or a read already published writes none.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import vector from '../../../../../../contracts/updates/signature-vector.json';
import { SIGNATURE_HEADER, signatureHeader } from '@/lib/updates/publish-auth';
import type { PublishedRead } from '@/lib/updates/store';

const fakes = vi.hoisted(() => ({ reads: new Map<string, unknown>(), rehearsals: new Map<string, unknown>(), saveReadCopy: vi.fn(), final: false, order: [] as string[] }));
const SESSION = '2026-11-05';
const HASH = 'a'.repeat(64);

vi.mock('@/lib/updates/store', async () => {
  const actual = await vi.importActual<typeof import('@/lib/updates/store')>('@/lib/updates/store');
  return {
    ...actual,
    updatesAvailable: () => true,
    loadFacts: async (session: string) => (session === '2026-11-05' ? { session, hash: 'a'.repeat(64) } : null),
    loadFinalFacts: async (session: string) => (fakes.final ? { session, hash: 'a'.repeat(64) } : null),
    saveFacts: async () => void fakes.order.push('facts'),
    markRefreshed: async () => void fakes.order.push('marked'),
    loadRefreshed: async () => false,
    loadRead: async (session: string) => fakes.reads.get(session) ?? null,
    saveRead: async (read: PublishedRead) => {
      fakes.order.push('read');
      fakes.reads.set(read.session, read);
    },
    saveRehearsal: async (read: PublishedRead) => void fakes.rehearsals.set(read.session, read),
  };
});
vi.mock('@/lib/updates/saved-read', () => ({ saveReadCopy: fakes.saveReadCopy }));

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
  fakes.reads.clear();
  fakes.rehearsals.clear();
  fakes.final = false;
  fakes.order.length = 0;
  fakes.saveReadCopy.mockReset().mockImplementation(async () => {
    fakes.order.push('copy');
    return true;
  });
});
afterEach(() => vi.unstubAllEnvs());

describe('the saved copy of a published read', () => {
  it('is written with the read exactly as it was stored', async () => {
    expect((await post()).status).toBe(200);
    expect(fakes.saveReadCopy).toHaveBeenCalledTimes(1);
    expect(fakes.saveReadCopy).toHaveBeenCalledWith(fakes.reads.get(SESSION));
  });

  it('never fails the publish when the copy is not saved', async () => {
    fakes.saveReadCopy.mockResolvedValue(false);
    const response = await post();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, session: SESSION, rehearsal: false });
    expect(fakes.reads.has(SESSION)).toBe(true);
  });

  it('is written last, after a rewrite from the final volume is marked as done', async () => {
    fakes.final = true;
    expect((await post()).status).toBe(200);
    expect(fakes.order).toEqual(['facts', 'read', 'marked', 'copy']);
  });

  it('is not written for a rehearsal, or for a session that is already published', async () => {
    await post({ rehearsal: true });
    expect(fakes.rehearsals.has(SESSION)).toBe(true);
    expect(fakes.saveReadCopy).not.toHaveBeenCalled();
    await post();
    expect(fakes.saveReadCopy).toHaveBeenCalledTimes(1);
    expect(await (await post()).json()).toMatchObject({ ok: true, already: true });
    expect(fakes.saveReadCopy).toHaveBeenCalledTimes(1);
  });
});
