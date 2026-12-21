import { afterEach, describe, expect, it, vi } from 'vitest';
import { listingProblem } from '@/lib/request-quote';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('checking a listing before a name is saved on this device', () => {
  it('passes a listed name, and gives the reason for one that is not', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ valid: true }));
    expect(await listingProblem('ADBE')).toBeNull();
    vi.stubGlobal('fetch', async () => Response.json({ valid: false, error: 'No dated market price found for ZZZZ.' }));
    expect(await listingProblem('ZZZZ')).toBe('No dated market price found for ZZZZ.');
  });

  it('gives up on a check that never answers, so the card is never stuck on saving', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    let said: string | null | undefined;
    void listingProblem('ADBE').then((words) => { said = words; });
    await vi.advanceTimersByTimeAsync(11_900);
    expect(said).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    expect(said).toBe('Could not check this ticker right now.');
    expect(vi.getTimerCount()).toBe(0);
  });
});
