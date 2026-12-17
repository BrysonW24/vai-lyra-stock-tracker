import { NextRequest } from 'next/server';
import { describe, it, expect, vi } from 'vitest';
import { POST } from '../route';

const { upsert, count, filters } = vi.hoisted(() => ({
  upsert: vi.fn(), count: vi.fn(), filters: vi.fn(),
}));

vi.mock('@/lib/messaging/ledger', () => ({ record: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user1' } } }) },
    from: (table: string) => ({
      upsert,
      update: () => ({
        eq(key: string, value: string) {
          filters(table, key, value);
          return this;
        },
        error: null,
      }),
      select: () => ({
        eq(key: string, value: unknown) {
          filters(table, key, value);
          return this;
        },
        count: count(),
        error: null,
      }),
    }),
  }),
}));

describe('turning off push on this phone', () => {
  it.each([0, 1])('preserves account delivery with %i other active devices', async (remaining) => {
    vi.clearAllMocks();
    count.mockReturnValue(remaining);
    const endpoint = 'https://example.invalid/this-device';
    const result = await POST(new NextRequest('http://localhost/api/push/unsubscribe', {
      method: 'POST', body: JSON.stringify({ endpoint }),
    }));
    expect(await result.json()).toEqual({ ok: true, otherDevices: remaining > 0 });
    expect(filters.mock.calls).toEqual([
      ['push_subscriptions', 'user_id', 'user1'],
      ['push_subscriptions', 'endpoint', endpoint],
      ['push_subscriptions', 'user_id', 'user1'],
      ['push_subscriptions', 'is_active', true],
    ]);
    if (remaining) expect(upsert).not.toHaveBeenCalled();
    else expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ user_id: 'user1', push_enabled: false }), { onConflict: 'user_id' });
  });
});
