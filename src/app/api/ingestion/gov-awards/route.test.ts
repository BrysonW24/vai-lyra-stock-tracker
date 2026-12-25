/** Home counts these awards. A read nobody answered must reach it as a failure, not as a list of none. */
import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ read: vi.fn(), store: vi.fn(async (..._args: unknown[]) => 1), later: [] as (() => unknown)[] }));
vi.mock('next/server', async (original) => ({ ...(await original<typeof import('next/server')>()), after: (work: () => unknown) => { mocks.later.push(work); } }));
vi.mock('@/lib/ingestion/usaspending', () => ({ resolveGovAwards: mocks.read }));
vi.mock('@/lib/ingestion/store-awards', () => ({ storeLiveAwards: mocks.store }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServiceClient: () => null }));

import { GET } from './route';

const answer = (over: object) => ({
  awards: [], source: 'none', fetchedAt: '2026-12-24T00:00:00Z', lastReadAt: '', liveAwardCount: 0,
  recipientsQueried: 30, recipientsSucceeded: 0, recipientsWithAwards: 0, readStatus: 'failed', ...over,
});

beforeEach(() => { mocks.later.length = 0; mocks.store.mockClear(); });

it('says a silent source failed, and lets nobody hold on to that', async () => {
  mocks.read.mockResolvedValue(answer({}));
  const response = await GET();
  expect((await response.json()).ok).toBe(false);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(mocks.store).not.toHaveBeenCalled();
});

it('answers with what is held, then stores what was read after the reply', async () => {
  const rest = answer({ readStatus: 'complete', recipientsSucceeded: 30, source: 'live', lastReadAt: '2026-12-24T07:00:30Z' });
  mocks.read.mockResolvedValue(answer({ readStatus: 'partial', recipientsSucceeded: 4, source: 'live', lastReadAt: '2026-12-24T07:00:08Z', rest: Promise.resolve(rest) }));
  const response = await GET();
  const body = await response.json();
  expect(body).toMatchObject({ ok: true, source: 'live', readStatus: 'partial' });
  // Nobody may be handed this part after the rest has been read.
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(body.rest).toBeUndefined();
  expect(mocks.store).toHaveBeenCalledTimes(1);
  await Promise.all(mocks.later.map((work) => work()));
  expect(mocks.store).toHaveBeenCalledTimes(2);
  expect(mocks.store.mock.calls[1]![1]).toBe(rest.awards);
});

it('lets a whole answer be held, and answers inside the eight seconds Home gives it', async () => {
  mocks.read.mockResolvedValue(answer({ readStatus: 'complete', recipientsSucceeded: 30 }));
  const response = await GET();
  expect(response.headers.get('cache-control')).toContain('s-maxage=1800');
  expect(mocks.read.mock.calls.at(-1)![0].waitMs).toBeLessThan(8_000);
});
