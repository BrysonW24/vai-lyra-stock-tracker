import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ collect: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock('../world-event-links', () => ({ collectWorldEventCandidates: mocks.collect }));

import { readWorldEventCandidates } from '../world-event-cache';

describe('world-event activation', () => {
  beforeEach(() => { delete process.env.MARKET_STORY_WORLD_EVENTS_ENABLED; mocks.collect.mockReset(); });

  it('performs no discovery or publisher read by default', async () => {
    expect(await readWorldEventCandidates()).toEqual([]);
    expect(mocks.collect).not.toHaveBeenCalled();
  });

  it('fails closed if the optional cached refresh fails', async () => {
    process.env.MARKET_STORY_WORLD_EVENTS_ENABLED = 'true';
    mocks.collect.mockRejectedValue(new Error('index unavailable'));
    expect(await readWorldEventCandidates()).toEqual([]);
  });
});
