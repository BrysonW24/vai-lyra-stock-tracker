/** The demo rows were deleted from production: an empty live table must not bring the sample back. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

let result: { data: unknown; error: unknown };
const createSupabaseServerClient = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: () => createSupabaseServerClient() }));

import { getCalendarEventsLive } from '@/lib/calendar-live';
import { getFundamentalsLive } from '@/lib/fundamentals-live';

beforeEach(() => {
  result = { data: [], error: null };
  const query: Record<string, unknown> = {
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
  };
  for (const method of ['select', 'gte', 'lte', 'order', 'limit']) query[method] = () => query;
  createSupabaseServerClient.mockReset().mockResolvedValue({ from: () => query });
});

describe('live mode with empty tables', () => {
  it('has no calendar events and no fundamentals, rather than sample ones', async () => {
    const calendar = await getCalendarEventsLive();
    expect(calendar).toMatchObject({ events: [], source: 'live' });
    expect(calendar.unavailable).toBeFalsy();
    const fundamentals = await getFundamentalsLive();
    expect(fundamentals).toMatchObject({ reports: [], source: 'live' });
    expect(fundamentals.unavailable).toBeFalsy();
  });

  it('says a failed read is unavailable, not empty', async () => {
    result = { data: null, error: { message: 'paused' } };
    expect(await getCalendarEventsLive()).toMatchObject({ events: [], unavailable: true });
    expect(await getFundamentalsLive()).toMatchObject({ reports: [], unavailable: true });
  });

  it('keeps the labelled sample without Supabase', async () => {
    createSupabaseServerClient.mockResolvedValue(null);
    expect((await getCalendarEventsLive()).source).toBe('sample');
    expect((await getFundamentalsLive()).reports.length).toBeGreaterThan(0);
  });
});
