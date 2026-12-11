import { afterEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ value: null as unknown }));
const pool = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/ai/credentials', () => ({ resolveAiCredentials: () => (pool.on ? { source: 'free_pool', provider: 'openai', apiKey: 'k' } : { source: 'none' }) }));
vi.mock('@/lib/cache', () => ({ cacheGet: async () => store.value, cacheSet: async () => undefined }));

import { fetchLiveSmartMoney } from '@/lib/smart-money-live';

afterEach(() => {
  vi.unstubAllEnvs();
  store.value = null;
  pool.on = false;
});

describe('the Smart Money page says when the feed was read (row 624)', () => {
  it('has no read time for the illustrative sample', async () => {
    vi.stubEnv('FINNHUB_API_KEY', '');
    const read = await fetchLiveSmartMoney();
    expect(read.live).toBe(false);
    expect(read.readAt).toBeNull();
  });

  it('gives the time of the read that was kept, not the time the page is drawn', async () => {
    vi.stubEnv('FINNHUB_API_KEY', 'k');
    pool.on = true;
    store.value = { items: [{ id: 'x', company: 'Acme' }], readAt: '2026-12-10T21:00:00.000Z' };
    const read = await fetchLiveSmartMoney();
    expect(read.live).toBe(true);
    expect(read.readAt).toBe('2026-12-10T21:00:00.000Z');
  });
});
