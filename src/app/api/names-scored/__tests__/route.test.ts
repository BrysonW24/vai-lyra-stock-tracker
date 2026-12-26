import { beforeEach, describe, expect, it, vi } from 'vitest';

const getDashboardData = vi.fn();
vi.mock('@/lib/data', () => ({ getDashboardData: () => getDashboardData() }));
const createSupabaseServerClient = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: () => createSupabaseServerClient() }));
const kept = new Map<string, unknown>();
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => kept.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => void kept.set(key, value),
}));

import { GET } from '@/app/api/names-scored/route';

const ordinaryRequest = () => new Request('http://localhost/api/names-scored');
const count = async () => ((await (await GET(ordinaryRequest())).json()) as { count: number | null }).count;
const activeBody = async () => (await (await GET(new Request('http://localhost/api/names-scored?active=1'))).json()) as { activeSymbols: string[] | null };
const active = vi.fn();
const eq = vi.fn(() => query);
const query = { select: () => query, eq, order: () => query, limit: () => active(), range: (from: number, to: number) => active(from, to) };

describe('how many names are scored', () => {
  beforeEach(() => {
    getDashboardData.mockReset();
    createSupabaseServerClient.mockReset().mockResolvedValue({ from: () => query });
    active.mockReset().mockResolvedValue({ data: [{ symbol: 'NVDA' }], error: null });
    eq.mockClear();
    kept.clear();
  });

  it('counts the live signals', async () => {
    getDashboardData.mockResolvedValue({ mode: 'supabase', tickers: [], signals: [{}, {}, {}] });
    expect(await count()).toBe(3);
  });

  it('returns the completed-run counts separately from latest visible signals', async () => {
    getDashboardData.mockResolvedValue({
      mode: 'supabase', tickers: [], signals: [{ symbol: 'AAA' }],
      latestRun: { coverage: { listed: 5, scored: 2, priceOnly: 1 } },
    });
    const body = await (await GET(ordinaryRequest())).json();
    expect(body.count).toBe(1);
    expect(body.coverage).toEqual({ listed: 5, scored: 2, priceOnly: 1 });
  });

  it('reads once and then serves the kept count', async () => {
    getDashboardData.mockResolvedValue({ mode: 'supabase', tickers: [], signals: [{}, {}] });
    expect(await count()).toBe(2);
    expect(await count()).toBe(2);
    expect(getDashboardData).toHaveBeenCalledTimes(1);
    expect(createSupabaseServerClient).not.toHaveBeenCalled();
  });

  it('keeps historical scored counts while removing a just-disabled name from the live badge set', async () => {
    getDashboardData.mockResolvedValue({ mode: 'supabase', tickers: [{ symbol: 'NVDA', category: 'technology' }], signals: [{ symbol: 'NVDA' }] });
    expect(await count()).toBe(1);
    expect(await activeBody()).toMatchObject({ activeSymbols: ['NVDA'] });
    active.mockResolvedValue({ data: [], error: null });
    expect(await activeBody()).toMatchObject({ activeSymbols: [] });
    expect(await count()).toBe(1);
    expect(getDashboardData).toHaveBeenCalledTimes(1);
    expect(active).toHaveBeenCalledTimes(2);
    expect(eq).toHaveBeenCalledWith('is_active', true);
    expect(eq).toHaveBeenCalledWith('scan_enabled', true);
  });

  it('does not claim an active name when provider state is unavailable', async () => {
    getDashboardData.mockResolvedValue({ mode: 'supabase', tickers: [{ symbol: 'NVDA', category: 'technology' }], signals: [{ symbol: 'NVDA' }] });
    active.mockResolvedValue({ data: null, error: { message: 'unavailable' } });
    expect(await activeBody()).toMatchObject({ activeSymbols: null });
    expect(createSupabaseServerClient).toHaveBeenCalledTimes(1);
    expect(getDashboardData).not.toHaveBeenCalled();
  });

  it('names every active company when the list is longer than one answer holds, and none when part of it failed', async () => {
    const names = Array.from({ length: 1200 }, (_, i) => ({ symbol: `T${i}` }));
    active.mockImplementation(async (from = 0, to = 999) => ({ data: names.slice(from, to + 1), error: null }));
    expect((await activeBody()).activeSymbols).toHaveLength(1200);
    active.mockImplementation(async (from = 0) => (from === 0 ? { data: names.slice(0, 1000), error: null } : { data: null, error: { message: 'unavailable' } }));
    expect((await activeBody()).activeSymbols).toBeNull();
  });

  it('can name the enabled schedule even before the first completed scan', async () => {
    getDashboardData.mockResolvedValue({ mode: 'supabase', tickers: [{ symbol: 'NVDA' }], signals: [] });
    expect(await activeBody()).toMatchObject({ activeSymbols: ['NVDA'] });
  });

  it('splits the same names by stored category, adding up to the count', async () => {
    getDashboardData.mockResolvedValue({
      mode: 'supabase',
      tickers: [{ symbol: 'NVDA', category: 'ai_infrastructure' }, { symbol: 'AMD', category: 'semiconductor' }, { symbol: 'MU', category: 'semiconductor' }, { symbol: 'NOSIGNAL', category: 'software' }],
      signals: [{ symbol: 'NVDA' }, { symbol: 'AMD' }, { symbol: 'MU' }, { symbol: 'NEW' }],
    });
    const body = (await (await GET(ordinaryRequest())).json()) as { count: number; categories: Record<string, number> };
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
