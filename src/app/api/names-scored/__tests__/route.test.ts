import { beforeEach, describe, expect, it, vi } from 'vitest';

const getDashboardData = vi.fn();
vi.mock('@/lib/data', () => ({ getDashboardData: () => getDashboardData() }));
const kept = new Map<string, unknown>();
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => kept.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => void kept.set(key, value),
}));

import { GET } from '@/app/api/names-scored/route';

const count = async () => ((await (await GET()).json()) as { count: number | null }).count;

describe('how many names are scored', () => {
  beforeEach(() => {
    getDashboardData.mockReset();
    kept.clear();
  });

  it('counts the live signals', async () => {
    getDashboardData.mockResolvedValue({ mode: 'supabase', tickers: [], signals: [{}, {}, {}] });
    expect(await count()).toBe(3);
  });

  it('reads once and then serves the kept count', async () => {
    getDashboardData.mockResolvedValue({ mode: 'supabase', tickers: [], signals: [{}, {}] });
    expect(await count()).toBe(2);
    expect(await count()).toBe(2);
    expect(getDashboardData).toHaveBeenCalledTimes(1);
  });

  it('splits the same names by stored category, adding up to the count', async () => {
    getDashboardData.mockResolvedValue({
      mode: 'supabase',
      tickers: [{ symbol: 'NVDA', category: 'ai_infrastructure' }, { symbol: 'AMD', category: 'semiconductor' }, { symbol: 'MU', category: 'semiconductor' }, { symbol: 'NOSIGNAL', category: 'software' }],
      signals: [{ symbol: 'NVDA' }, { symbol: 'AMD' }, { symbol: 'MU' }, { symbol: 'NEW' }],
    });
    const body = (await (await GET()).json()) as { count: number; categories: Record<string, number> };
    expect(body.count).toBe(4);
    expect((body as unknown as { symbols: string[] }).symbols).toEqual(['NVDA', 'AMD', 'MU', 'NEW']);
    expect(body.categories).toEqual({ ai_infrastructure: 1, semiconductor: 2, unknown: 1 });
  });

  it.each([
    ['sample data', { mode: 'demo', signals: [{}] }],
    ['an empty read', { mode: 'supabase', signals: [] }],
  ])('gives nothing for %s', async (_name, data) => {
    getDashboardData.mockResolvedValue(data);
    expect(await count()).toBeNull();
  });

  it('gives nothing when the read throws', async () => {
    getDashboardData.mockImplementation(() => { throw new Error('down'); });
    expect(await count()).toBeNull();
  });
});
