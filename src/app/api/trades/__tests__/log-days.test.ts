/** GET /api/trades hands back the day saved with each trade, and null where none is: the log needs it to say either. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/trades/route';

const row = { id: 'a', symbol: 'NWR', side: 'buy', created_at: '2026-12-08T04:00:00Z', traded_on: '2026-11-23', raw_text: 'private words' };
const server = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => server.client, createSupabaseServiceClient: () => null }));

/** Gives back only the columns that were asked for, as the database does. */
const client = (rows: Array<Record<string, unknown>>) => ({
  auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
  from: () => ({
    select: (columns: string) => {
      const asked = columns.split(',').map((name) => name.trim());
      const data = rows.map((full) => Object.fromEntries(asked.filter((name) => name in full).map((name) => [name, full[name]])));
      return { order: () => ({ limit: async () => ({ data, error: null }) }) };
    },
  }),
});

describe('the trade log an account reads', () => {
  beforeEach(() => {
    server.client = client([row, { ...row, id: 'b', traded_on: null }]);
  });

  it('has the day saved with each trade, null where there is none, and not the words it was typed in', async () => {
    const { logs } = (await (await GET()).json()) as { logs: Array<Record<string, unknown>> };
    expect(logs.map((log) => log.traded_on)).toEqual(['2026-11-23', null]);
    expect(logs[0]).not.toHaveProperty('raw_text');
  });
});
