import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkListing } from '@/lib/listing-check';
import { requestTickerLookup } from '@/lib/request-quote';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const says = (body: object, init?: ResponseInit) => async () => Response.json(body, init);

describe('the listing check before a name is saved on this device', () => {
  it('tells a listed name from one with no listing, and gives the reason', async () => {
    expect(await checkListing(says({ valid: true }), 'ADBE')).toEqual({ listed: true });
    expect(await checkListing(says({ valid: false, error: 'No dated market price found for ZZZZ.' }), 'ZZZZ')).toEqual({ listed: false, why: 'No dated market price found for ZZZZ.' });
    expect(await checkListing(says({ valid: false }), 'ZZZZ')).toEqual({ listed: false, why: 'No market listing found for this ticker.' });
  });

  it('does not call a name unlisted when the check itself failed', async () => {
    expect(await checkListing(says({ error: 'busy' }, { status: 503 }), 'ADBE')).toEqual({ listed: null });
    expect(await checkListing(async () => { throw new Error('offline'); }, 'ADBE')).toEqual({ listed: null });
  });

  it.each([
    ['never answers', () => new Promise<Response>(() => {})],
    ['answers, but its body never arrives', async () => ({ ok: true, json: () => new Promise(() => {}) }) as unknown as Response],
  ])('gives up after twelve seconds on a check that %s, and tells it to stop', async (_how, stuck) => {
    vi.useFakeTimers();
    let told: AbortSignal | undefined;
    let found: unknown;
    void checkListing((_symbol, _account, signal) => {
      told = signal;
      return stuck();
    }, 'ADBE').then((listing) => { found = listing; });
    await vi.advanceTimersByTimeAsync(11_900);
    expect(found).toBeUndefined();
    expect(told?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(found).toEqual({ listed: null });
    expect(told?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves no timer running once it has an answer', async () => {
    vi.useFakeTimers();
    expect(await checkListing(says({ valid: true }), 'ADBE')).toEqual({ listed: true });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ends the real request to the price lookup, not only the wait for it', async () => {
    vi.useFakeTimers();
    const sent: RequestInit[] = [];
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
      sent.push(init);
      return new Promise(() => {});
    });
    void checkListing(requestTickerLookup, 'ADBE');
    await vi.advanceTimersByTimeAsync(12_100);
    expect(sent).toHaveLength(1);
    expect(sent[0].signal?.aborted).toBe(true);
    expect(sent[0].credentials).toBe('omit');
  });
});
