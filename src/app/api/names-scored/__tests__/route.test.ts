import { beforeEach, describe, expect, it, vi } from 'vitest';

const getDashboardData = vi.fn();
vi.mock('@/lib/data', () => ({ getDashboardData: () => getDashboardData() }));
const kept = new Map<string, number>();
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => kept.get(key) ?? null,
  cacheSet: async (key: string, value: number) => void kept.set(key, value),
}));

import { GET } from '@/app/api/names-scored/route';

const count = async () => ((await (await GET()).json()) as { count: number | null }).count;

describe('how many names are scored', () => {
  beforeEach(() => {
    getDashboardData.mockReset();
    kept.clear();
  });

  it('counts the live signals', async () => {
    getDashboardData.mockResolvedValue({ mode: 'supabase', signals: [{}, {}, {}] });
    expect(await count()).toBe(3);
  });

  it('reads once and then serves the kept count', async () => {
    getDashboardData.mockResolvedValue({ mode: 'supabase', signals: [{}, {}] });
    expect(await count()).toBe(2);
    expect(await count()).toBe(2);
    expect(getDashboardData).toHaveBeenCalledTimes(1);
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
