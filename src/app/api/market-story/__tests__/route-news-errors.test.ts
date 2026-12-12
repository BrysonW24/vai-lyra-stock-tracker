import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ client: vi.fn() }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ mode: 'demo', unavailable: false, signals: [], portfolio: [], watchlist: [] }) }));
vi.mock('@/lib/market-context-live', () => ({ getMarketContextLive: async () => null }));
vi.mock('@/lib/calendar-live', () => ({ getCalendarEventsLive: async () => null }));
vi.mock('@/lib/market-story/crossovers', () => ({ readCrossovers: async () => ({ status: 'unconfigured', crossovers: [] }) }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: mocks.client }));

import { GET } from '../route';

describe('market story news read failures', () => {
  beforeEach(() => mocks.client.mockReset());

  it('names the news read as unavailable when storage is not configured', async () => {
    mocks.client.mockResolvedValue(null);
    const response = await GET();
    expect((await response.json()).newsNotes).toEqual([{ kind: 'all' }]);
  });

  it('marks failed day queries as unread instead of claiming an empty day', async () => {
    const query = { select: vi.fn(), gte: vi.fn(), lt: vi.fn(), order: vi.fn(), limit: vi.fn() };
    query.select.mockReturnValue(query);
    query.gte.mockReturnValue(query);
    query.lt.mockReturnValue(query);
    query.order.mockReturnValue(query);
    query.limit.mockResolvedValue({ data: null, error: { message: 'private provider detail' } });
    mocks.client.mockResolvedValue({ from: () => query });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const response = await GET();
      const body = await response.json();
      expect(body.headlines).toEqual([]);
      expect(body.newsNotes.length).toBeGreaterThan(0);
      expect(body.newsNotes.every((note: { kind: string }) => note.kind === 'unread')).toBe(true);
      expect(JSON.stringify(body)).not.toContain('private provider detail');
    } finally {
      log.mockRestore();
    }
  });
});
