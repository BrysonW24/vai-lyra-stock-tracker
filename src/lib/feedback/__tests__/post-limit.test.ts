/** A post that gets no answer ends by itself, and is never called sent or not sent. */
import { afterEach, expect, it, vi } from 'vitest';
import { maxDuration } from '@/app/api/feedback/route';
import { postFeedback, troubleFrom } from '@/lib/feedback/post';

const POST = { type: 'bug' as const, message: 'the page is blank', email: '', agreedPublic: true };
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('ends as "GitHub did not answer", and not before the route has had all its time', async () => {
  const limit = new AbortController();
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
  vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) =>
    new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new DOMException('timed out', 'TimeoutError'))))));
  const posted = postFeedback(POST);
  expect(timeout.mock.calls[0][0]).toBeGreaterThan(maxDuration * 1_000);
  limit.abort();
  const answer = await posted;
  expect(answer).toEqual({ unsure: true });
  // The first may have gone through, so there is no second try.
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(troubleFrom(answer, true).lines).toContain('Lyra cannot tell whether it was posted.');
});
