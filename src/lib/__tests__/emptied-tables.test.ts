/** The demo rows were deleted from production: an empty live table must not bring the sample back. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

let result: { data: unknown; error: unknown };
const createSupabaseServerClient = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: () => createSupabaseServerClient() }));

import { getCalendarEventsLive } from '@/lib/calendar-live';

beforeEach(() => {
  result = { data: [], error: null };
  const query: Record<string, unknown> = {
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
  };
  for (const method of ['select', 'gte', 'lte', 'order', 'limit', 'range']) query[method] = () => query;
  createSupabaseServerClient.mockReset().mockResolvedValue({ from: () => query });
});

describe('live mode with empty tables', () => {
  it('has no calendar events, rather than sample ones', async () => {
    const calendar = await getCalendarEventsLive();
    expect(calendar).toMatchObject({ events: [], source: 'live' });
    expect(calendar.unavailable).toBeFalsy();
  });

  it('says a failed read is unavailable, not empty', async () => {
    result = { data: null, error: { message: 'paused' } };
    expect(await getCalendarEventsLive()).toMatchObject({ events: [], unavailable: true });
  });

  it('keeps the labelled sample without Supabase', async () => {
    createSupabaseServerClient.mockResolvedValue(null);
    expect((await getCalendarEventsLive()).source).toBe('sample');
  });
});

it('uses the latest source read of a displayable event for calendar freshness', async () => {
  result = {
    error: null,
    data: [
      { event_id: 'earnings-a', event_date: '2026-12-14', event_type: 'earnings', title: 'Earnings A',
        source_name: 'Provider', read_at: '2026-12-12T10:00:00Z', created_at: '2026-07-17T00:00:00Z' },
      { event_id: 'invalid', event_type: 'earnings', title: 'Invalid',
        source_name: 'Provider', read_at: '2026-12-13T10:00:00Z' },
    ],
  };
  expect((await getCalendarEventsLive()).updatedAt).toBe('2026-12-12T10:00:00.000Z');
  result = { error: null, data: [{ event_id: 'b', event_date: '2026-12-15', event_type: 'macro',
    title: 'Macro B', created_at: '2026-12-13T00:00:00Z' }] };
  expect((await getCalendarEventsLive()).updatedAt).toBeNull();
});
