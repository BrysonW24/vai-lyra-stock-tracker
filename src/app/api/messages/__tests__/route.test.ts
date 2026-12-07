import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = { user: 'u1' as string | null, filters: [] as unknown[][] };

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null } }) },
    from: () => {
      const query: Record<string, unknown> = {};
      for (const method of ['select', 'order', 'limit', 'in']) query[method] = () => query;
      query.eq = (...args: unknown[]) => {
        db.filters.push(args);
        return query;
      };
      query.then = (resolve: (value: unknown) => unknown) => resolve({ data: [], error: null });
      return query;
    },
  }),
}));

import { GET } from '../route';

beforeEach(() => Object.assign(db, { user: 'u1', filters: [] }));

describe('/api/messages', () => {
  it('reads only the signed-in reader and refuses a stranger', async () => {
    expect(await (await GET()).json()).toEqual({ ok: true, messages: [] });
    expect(db.filters).toEqual([['user_id', 'u1']]);
    db.user = null;
    expect((await GET()).status).toBe(401);
  });
});
