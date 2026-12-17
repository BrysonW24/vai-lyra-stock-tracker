/** GET /api/notifications says when the settings could not be read; it never answers a failure with the defaults. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const failing = vi.hoisted(() => ({ table: '' as string, code: undefined as string | undefined }));

function chain(table: string) {
  const result = () =>
    table === failing.table
      ? { data: null, count: null, error: { message: 'boom', code: failing.code } }
      : { data: table === 'user_alert_preferences' ? { alerts_enabled: false } : table === 'profiles' ? { display_name: 'Sam' } : [], count: 0, error: null };
  const node: Record<string, unknown> = {};
  for (const method of ['select', 'eq']) node[method] = () => node;
  node.maybeSingle = async () => result();
  node.then = (resolve: (value: unknown) => unknown) => resolve(result());
  return node;
}

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) }, from: chain }),
  createSupabaseServiceClient: () => null,
}));

import { GET } from '../route';

describe('GET /api/notifications', () => {
  beforeEach(() => {
    failing.table = '';
    failing.code = undefined;
  });

  it.each(['user_alert_preferences', 'notification_channels', 'push_subscriptions'])('a failed read of %s is a 503 that says so, with no settings in it', async (table) => {
    failing.table = table;
    const res = await GET();
    const body = (await res.json()) as Record<string, unknown>;
    expect(res.status).toBe(503);
    expect(body.ok).toBe(false);
    expect(body.readFailed).toBe(true);
    expect(body.preferences).toBeUndefined();
    expect(body.unavailable).toBeUndefined();
  });

  it('answers when every read works', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(((await res.json()) as { ok: boolean }).ok).toBe(true);
  });

  it('treats a table that is not there as holding nothing, as before', async () => {
    failing.table = 'user_alert_preferences';
    failing.code = '42P01';
    expect((await GET()).status).toBe(200);
  });
});
