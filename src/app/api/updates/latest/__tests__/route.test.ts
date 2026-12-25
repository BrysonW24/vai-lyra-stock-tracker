/**
 * GET /api/updates/latest when the shared store does not answer (25 Dec 2026): the database's copy of
 * the last published read is given, marked as saved. With no copy it is still an error, never "none published".
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublishedRead } from '@/lib/updates/store';

const fakes = vi.hoisted(() => ({ available: true, loadLatestRead: vi.fn(), loadSavedRead: vi.fn() }));
vi.mock('@/lib/updates/store', async () => {
  const actual = await vi.importActual<typeof import('@/lib/updates/store')>('@/lib/updates/store');
  return { ...actual, updatesAvailable: () => fakes.available, loadLatestRead: fakes.loadLatestRead };
});
vi.mock('@/lib/updates/saved-read', () => ({ loadSavedRead: fakes.loadSavedRead }));

import { GET } from '../route';
import { StoreUnavailableError } from '@/lib/updates/store';

const friday: PublishedRead = {
  kind: 'market_read', session: '2026-12-11', factsHash: 'fri', publishedAt: '2026-12-11T22:10:00Z',
  figures: [{ title: 'The session', lines: ['41 closed higher, 20 lower, 3 flat.'] }], prose: null, proseNote: null, writer: null,
};
const answer = async (response: Response) => ({ status: response.status, ...((await response.json()) as Record<string, unknown>) });

beforeEach(() => {
  fakes.available = true;
  fakes.loadLatestRead.mockReset().mockResolvedValue(friday);
  fakes.loadSavedRead.mockReset().mockResolvedValue({ ...friday, session: '2026-12-10' });
});

describe('GET /api/updates/latest', () => {
  it("gives the store's read and never asks the database while the store answers", async () => {
    expect(await answer(await GET())).toEqual({ status: 200, ok: true, read: friday });
    fakes.loadLatestRead.mockResolvedValue(null);
    expect(await answer(await GET())).toEqual({ status: 200, ok: true, read: null });
    expect(fakes.loadSavedRead).not.toHaveBeenCalled();
  });

  it('gives the last saved read, marked as saved and not cached, when the store does not answer', async () => {
    fakes.loadLatestRead.mockRejectedValue(new Error('upstash 503'));
    const response = await GET();
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await answer(response)).toEqual({ status: 200, ok: true, read: { ...friday, session: '2026-12-10' }, saved: true });
  });

  it('is still an error when the store does not answer and there is no copy', async () => {
    fakes.loadLatestRead.mockRejectedValue(new Error('upstash 503'));
    fakes.loadSavedRead.mockResolvedValue(null);
    expect(await answer(await GET())).toEqual({ status: 500, ok: false, reason: 'error' });
    fakes.loadSavedRead.mockRejectedValue(new Error('database away'));
    expect(await answer(await GET())).toEqual({ status: 500, ok: false, reason: 'error' });
  });

  it('does not use the copy where updates are not switched on', async () => {
    fakes.available = false;
    expect(await answer(await GET())).toEqual({ status: 503, ok: false, reason: 'not_configured' });
    fakes.available = true;
    fakes.loadLatestRead.mockRejectedValue(new StoreUnavailableError());
    expect(await answer(await GET())).toEqual({ status: 503, ok: false, reason: 'not_configured' });
    expect(fakes.loadSavedRead).not.toHaveBeenCalled();
  });
});
