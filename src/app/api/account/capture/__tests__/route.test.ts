/** An account that never chose keeps; one that chose off does not; an unreadable switch keeps nothing. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

let settings: { data: unknown; error: unknown };
let writes: { table: string; row: unknown }[];

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => settings }) }),
      insert: async (row: unknown) => (writes.push({ table, row }), { error: null }),
      upsert: async (row: unknown) => (writes.push({ table, row }), { error: null }),
    }),
  }),
}));

import { POST as record } from '@/app/api/interaction/route';
import { PERSON_TABLES } from '@/lib/person-data';
import { GET, POST } from '../route';

const request = (body: unknown) => ({ json: async () => body }) as unknown as NextRequest;
const search = () => record(request({ eventType: 'ticker_search', entityType: 'ticker', entityId: 'TXN' }));

beforeEach(() => {
  settings = { data: null, error: null };
  writes = [];
});

describe('keeping what a reader opens and searches', () => {
  it.each([
    ['no settings row', null],
    ['not chosen yet', { twin_capture_enabled: null }],
    ['chosen on', { twin_capture_enabled: true }],
  ])('records for an account with %s', async (_, data) => {
    settings = { data, error: null };
    await search();
    expect(writes.map((w) => w.table)).toEqual(['interaction_events']);
  });

  it('records nothing for an account that chose off, or when the switch cannot be read', async () => {
    settings = { data: { twin_capture_enabled: false }, error: null };
    await search();
    settings = { data: null, error: { message: 'down' } };
    await search();
    expect(writes).toEqual([]);
  });

  it('saves the switch without touching another setting, and reads it back', async () => {
    expect((await (await POST(request({ on: false }))).json()).on).toBe(false);
    expect(writes).toEqual([{ table: 'user_settings', row: { user_id: 'u1', twin_capture_enabled: false } }]);
    settings = { data: { twin_capture_enabled: false }, error: null };
    expect((await (await GET()).json()).on).toBe(false);
  });

  it('keeps views and searches in the account export and delete', () => {
    expect(PERSON_TABLES.map((entry) => entry.table)).toEqual(expect.arrayContaining(['interaction_events', 'chat_turns']));
  });
});
