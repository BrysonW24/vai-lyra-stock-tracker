import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { KnowsSection } from '@/lib/knows/sections';

type Result = { data?: unknown; count?: number; error?: { code: string } | null };
const db = {
  user: 'u1' as string | null,
  tables: {} as Record<string, Result>,
  writes: [] as Array<{ client: string; table: string; op: string; value?: unknown; filters: unknown[][] }>,
};

/** A query that records its filters and resolves to the table's answer. */
function client(name: 'session' | 'admin') {
  return {
    auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null } }) },
    from: (table: string) => {
      const filters: unknown[][] = [];
      let write: (typeof db.writes)[number] | null = null;
      const query: Record<string, unknown> = {};
      for (const method of ['select', 'maybeSingle', 'eq', 'not', 'limit']) {
        query[method] = (...args: unknown[]) => {
          if (method === 'eq') filters.push(args);
          return query;
        };
      }
      for (const op of ['update', 'delete']) {
        query[op] = (value?: unknown) => {
          write = { client: name, table, op, value, filters };
          db.writes.push(write);
          return query;
        };
      }
      query.then = (resolve: (value: Result) => unknown) => resolve({ data: null, error: null, ...(write ? {} : db.tables[table]) });
      return query;
    },
  };
}

vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => client('session') }));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: () => client('admin') }));

import { DELETE, GET } from '../route';

const read = async () => (await (await GET()).json()) as { ok: boolean; sections: KnowsSection[] };
const section = (sections: KnowsSection[], id: string) => sections.find((s) => s.id === id)!;
const erase = async (body: unknown) =>
  (await DELETE(new NextRequest('http://lyra.test/api/account/knows', { method: 'DELETE', body: JSON.stringify(body) }))).status;

beforeEach(() => Object.assign(db, { user: 'u1', tables: {}, writes: [] }));

describe('/api/account/knows', () => {
  it('refuses a stranger', async () => {
    db.user = null;
    expect((await GET()).status).toBe(401);
    expect(await erase({ item: 'noticed' })).toBe(401);
    expect(db.writes).toHaveLength(0);
  });

  it('reads the account, and a missing preference table is not a failure', async () => {
    db.tables = {
      operator_profiles: { data: { risk_comfort: 'balanced' } },
      portfolio_positions: { count: 3 },
      preference_profiles: { error: { code: 'PGRST205' } },
      notification_channels: { data: [{ channel_type: 'telegram' }] },
    };
    const { sections } = await read();
    expect(section(sections, 'setup').facts).toContainEqual({ label: 'Comfort with risk', value: 'balanced' });
    expect(section(sections, 'book').facts).toContainEqual({ label: 'Holdings', value: '3' });
    expect(section(sections, 'messages').state).toBe('ok');
    expect(section(sections, 'noticed').state).toBe('ok');
  });

  it('marks only the section whose read failed', async () => {
    db.tables = { portfolio_positions: { error: { code: '500' } } };
    const { sections } = await read();
    expect(section(sections, 'book').state).toBe('unavailable');
    expect(section(sections, 'setup').state).toBe('ok');
  });

  it('clears noticed activity for the signed-in id only, whatever the request says', async () => {
    expect(await erase({ item: 'noticed', user_id: 'someone-else' })).toBe(200);
    expect(db.writes.map((w) => [w.client, w.table, w.op, w.filters])).toEqual([
      ['admin', 'interaction_events', 'delete', [['user_id', 'u1']]],
      ['session', 'chat_turns', 'delete', [['user_id', 'u1']]],
    ]);
  });

  it('switches keeping off for that account', async () => {
    expect(await erase({ item: 'capture' })).toBe(200);
    expect(db.writes[0]).toMatchObject({ table: 'user_settings', value: { twin_capture_enabled: false }, filters: [['user_id', 'u1']] });
  });

  it('nulls the setup answers and rejects anything else', async () => {
    expect(await erase({ item: 'setup' })).toBe(200);
    expect(db.writes[0]).toMatchObject({ table: 'operator_profiles', op: 'update', value: { risk_comfort: null, cash_available: null } });
    expect(await erase({ item: 'holdings' })).toBe(400);
  });
});

describe('/api/account/knows - everything else kept', () => {
  it('counts holding plans, trade reasons and the other records', async () => {
    db.tables = { holding_plans: { count: 2 }, trade_reasons: { error: { code: 'PGRST205' } }, paper_trades: { count: 4 }, ai_runs: { count: 7 } };
    const { sections } = await read();
    expect(section(sections, 'book').facts).toEqual(
      expect.arrayContaining([
        { label: 'Holding plans you wrote', value: '2, shown on Portfolio' },
        { label: 'Reasons you wrote for trades', value: 'kept on the device you wrote them on' },
      ]),
    );
    expect(section(sections, 'records').facts).toEqual([
      { label: 'Paper trading records', value: '4 kept, shown on Paper Bot' },
      { label: 'Records of AI and app use', value: '7 kept, in the download' },
    ]);
  });

  it('says data unavailable, never "nothing else", when a count fails', async () => {
    db.tables = { ai_runs: { error: { code: '57014' } } };
    expect(section((await read()).sections, 'records').state).toBe('unavailable');
  });
});
