import { beforeEach, describe, expect, it, vi } from 'vitest';

const getDashboardData = vi.fn();
vi.mock('@/lib/data', () => ({ getDashboardData: () => getDashboardData() }));

import { GET } from '@/app/api/names-scored/route';

const count = async () => ((await (await GET()).json()) as { count: number | null }).count;

describe('how many names are scored', () => {
  beforeEach(() => {
    getDashboardData.mockReset();
  });

  it('counts the live signals', async () => {
    getDashboardData.mockResolvedValue({ mode: 'supabase', signals: [{}, {}, {}] });
    expect(await count()).toBe(3);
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
