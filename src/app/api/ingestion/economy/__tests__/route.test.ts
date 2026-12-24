/** The daily read's door: only the job with the shared secret opens it, it says only counts, and nothing read is red. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const refresh = vi.fn();
vi.mock('@/lib/economy/refresh', () => ({ refreshAbsFigures: () => refresh() }));

import { POST } from '../route';

const counts = { series: 20, read: 20, held: 0, throughRba: 0, switchedOff: false };
const call = (secret?: string) => POST(new Request('https://lyra.test/api/ingestion/economy', { method: 'POST', headers: secret ? { 'x-notification-secret': secret } : {} }));

beforeEach(() => {
  refresh.mockReset().mockResolvedValue(counts);
  vi.stubEnv('NOTIFICATION_DISPATCH_SECRET', 'made-up-secret');
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://store.test');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'made-up-token');
});
afterEach(() => vi.unstubAllEnvs());

describe('POST /api/ingestion/economy', () => {
  it('reads nothing without the secret, with a wrong one, or when none is set', async () => {
    expect((await call()).status).toBe(401);
    expect((await call('made-up-secreT')).status).toBe(401);
    vi.stubEnv('NOTIFICATION_DISPATCH_SECRET', '');
    expect((await call('')).status).toBe(401);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('answers with counts only', async () => {
    const response = await call('made-up-secret');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, ...counts });
  });

  it('is red when the ABS gave nothing, unless it said it would be off', async () => {
    refresh.mockResolvedValue({ ...counts, read: 0, held: 20 });
    expect((await call('made-up-secret')).status).toBe(502);
    refresh.mockResolvedValue({ ...counts, read: 0, throughRba: 6, switchedOff: true });
    expect((await call('made-up-secret')).status).toBe(200);
  });

  it('says so when there is no shared store to keep the figures in', async () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('KV_REST_API_URL', '');
    expect((await call('made-up-secret')).status).toBe(503);
    expect(refresh).not.toHaveBeenCalled();
  });
});
