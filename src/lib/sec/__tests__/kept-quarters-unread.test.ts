/** A store that cannot be read is told apart from one that holds nothing. Nothing leaves this machine. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCacheForTests } from '@/lib/cache';
import { SCANNED_NAMES } from '../names';
import { keptQuarters, keptQuartersOrThrow } from '../read';

const FIRST = SCANNED_NAMES[0]![0];
const store = (answer: () => Response | Promise<Response>) => vi.stubGlobal('fetch', vi.fn(async () => answer()));

beforeEach(() => {
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://store.test');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'made-up');
  resetCacheForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetCacheForTests();
});

describe('the kept quarters', () => {
  it('are none when the store answers that it holds none', async () => {
    store(() => Response.json({ result: null }));
    expect(await keptQuartersOrThrow(FIRST)).toBeNull();
    expect(await keptQuarters(FIRST)).toBeNull();
  });

  it.each([
    ['refuses', () => new Response('no', { status: 500 })],
    ['answers with an error', () => Response.json({ error: 'over the limit' })],
    ['does not answer', () => Promise.reject(new Error('timed out'))],
    ['holds what is not readable', () => Response.json({ result: '{broken' })],
  ])('are a throw, and not none, when the store %s', async (_how, answer) => {
    store(answer);
    await expect(keptQuartersOrThrow(FIRST)).rejects.toThrow();
    // The pages that only add a line still go without it.
    expect(await keptQuarters(FIRST)).toBeNull();
  });
});
