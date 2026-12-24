import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { KnowsSection } from '@/lib/knows/sections';

type Result = { data?: unknown; count?: number; error?: { code: string } | null };
const db = {
  user: 'u1' as string | null,
  email: null as string | null,
  tables: {} as Record<string, Result>,
  writes: [] as Array<{ client: string; table: string; op: string; value?: unknown; filters: unknown[][] }>,
  /** What each database function answers with, and which were called. */
  functions: {} as Record<string, Result>,
  calls: [] as string[],
};

/** A query that records its filters and resolves to the table's answer. */
function client(name: 'session' | 'admin') {
  return {
    auth: {
      updateUser: async () => ({ error: null }),
      getUser: async () => ({
        data: { user: db.user ? { id: db.user, email: db.email, email_confirmed_at: db.email ? '2026-12-01' : null } : null },
      }),
    },
    rpc: async (fn: string) => {
      db.calls.push(fn);
      return { data: null, error: null, ...db.functions[fn] };
    },
    from: (table: string) => {
      const filters: unknown[][] = [];
      let write: (typeof db.writes)[number] | null = null;
      const query: Record<string, unknown> = {};
      for (const method of ['select', 'maybeSingle', 'eq', 'in', 'not', 'limit']) {
        query[method] = (...args: unknown[]) => {
          if (method === 'eq') filters.push(args);
          return query;
        };
      }
      for (const op of ['update', 'delete', 'upsert']) {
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

/** The Telegram circle store: what each key holds. */
const redis = { keys: null as Record<string, unknown> | null, down: false };
vi.mock('@/lib/cache', () => ({
  sharedStoreConfigured: () => redis.keys !== null,
  upstashCommand: async ([op, key, field]: string[]) => {
    if (redis.down) throw new Error('store down');
    const held = redis.keys?.[key] ?? null;
    return op === 'HGET' ? ((held as Record<string, string> | null)?.[field] ?? null) : held;
  },
}));

vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => client('session') }));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: () => client('admin') }));

import { DELETE, GET } from '../route';

const read = async () => (await (await GET()).json()) as { ok: boolean; sections: KnowsSection[] };
const section = (sections: KnowsSection[], id: string) => sections.find((s) => s.id === id)!;
const erase = async (body: unknown) =>
  (await DELETE(new NextRequest('http://lyra.test/api/account/knows', { method: 'DELETE', body: JSON.stringify(body) }))).status;

beforeEach(() => {
  Object.assign(db, { user: 'u1', email: null, tables: {}, writes: [], functions: {}, calls: [] });
  Object.assign(redis, { keys: null, down: false });
});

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
    expect(db.writes[0]).toMatchObject({ table: 'user_settings', value: { user_id: 'u1', twin_capture_enabled: false } });
  });

  it('nulls the setup answers and rejects anything else', async () => {
    expect(await erase({ item: 'setup' })).toBe(200);
    expect(db.writes[0]).toMatchObject({ table: 'operator_profiles', op: 'update', value: { risk_comfort: null, cash_available: null } });
    expect(await erase({ item: 'holdings' })).toBe(400);
  });

  it('removes the goal as a plan with the setup answers', async () => {
    expect(await erase({ item: 'setup' })).toBe(200);
    expect(db.calls).toEqual(['clear_account_goal']);
    expect(db.writes[0]).toMatchObject({ table: 'operator_profiles', op: 'update', value: { goal_target_amount: null } });
  });

  it.each(['PGRST202', '42883'])('still clears the answers where the goal plan is not applied yet (%s)', async (code) => {
    db.functions.clear_account_goal = { error: { code } };
    expect(await erase({ item: 'setup' })).toBe(200);
    expect(db.writes[0]).toMatchObject({ table: 'operator_profiles', op: 'update' });
  });

  it('clears nothing, and says it failed, when the goal plan could not be removed', async () => {
    db.functions.clear_account_goal = { error: { code: '57014' } };
    expect(await erase({ item: 'setup' })).toBe(500);
    expect(db.writes).toHaveLength(0);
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

describe('/api/account/knows - found by a linked chat or confirmed email, as the download finds them', () => {
  const where = "Lyra's Telegram circle store, in the download";

  it('lists sign-ups made signed out and what the Telegram circle holds', async () => {
    db.email = 'reader@example.com';
    db.tables = { telegram_chat_proofs: { data: [{ chat_id: '42' }] }, briefing_subscribers: { data: [{ id: 's1' }] } };
    redis.keys = {
      'lyra:circle:member:42': JSON.stringify({ chatId: '42', name: 'A', holdings: ['NVDA'] }),
      'lyra:circle:rated:42': ['m20261204'],
      'lyra:circle:ratings:m20261204': { '42': 'u', '7': 'd' },
      'lyra:circle:feedback': [JSON.stringify({ chatId: '42', text: 'mine' }), JSON.stringify({ chatId: '7', text: 'not mine' })],
    };
    expect(section((await read()).sections, 'records').facts).toEqual([
      { label: 'Evening briefing sign-ups, also ones made signed out', value: "1 kept in Lyra's database, in the download" },
      { label: 'Telegram circle membership: name, topics and holdings', value: `1 kept in ${where}` },
      { label: 'Telegram circle notes you sent', value: `1 kept in ${where}` },
      { label: 'Your thumbs up or down on Telegram circle reads', value: `1 kept in ${where}` },
    ]);
  });

  it('says data unavailable when the circle store cannot be read', async () => {
    db.tables = { telegram_chat_proofs: { data: [{ chat_id: '42' }] } };
    Object.assign(redis, { keys: {}, down: true });
    expect(section((await read()).sections, 'records').facts).toContainEqual({ label: 'Telegram circle', value: 'data unavailable' });
  });
});

describe('/api/account/knows - Telegram is listed only for a confirmed chat', () => {
  const rows = { data: [{ channel_type: 'email', destination: 'a@example.com' }, { channel_type: 'telegram', destination: '42' }] };
  const messages = async () => section((await read()).sections, 'messages').facts;

  it('lists it when this account confirmed that chat', async () => {
    db.tables = { notification_channels: rows, telegram_chat_proofs: { data: [{ chat_id: '42' }] } };
    expect(await messages()).toContainEqual({ label: 'Channels', value: 'email, telegram' });
  });

  it.each([
    ['no chat is confirmed', []],
    ['a different chat is confirmed', [{ chat_id: '7' }]],
  ])('leaves it out when %s', async (_why, proofs) => {
    db.tables = { notification_channels: rows, telegram_chat_proofs: { data: proofs } };
    const facts = await messages();
    expect(facts).toContainEqual({ label: 'Channels', value: 'email' });
    expect(facts.map((fact) => fact.label)).not.toContain('Telegram');
  });

  it.each(['PGRST205', '42501', '57014'])('says it cannot be confirmed when the record cannot be read (%s)', async (code) => {
    db.tables = { notification_channels: { data: [rows.data[1]] }, telegram_chat_proofs: { error: { code } } };
    const facts = await messages();
    expect(facts).toContainEqual({ label: 'Channels', value: 'none confirmed' });
    expect(facts).toContainEqual({ label: 'Telegram', value: 'the connection cannot be confirmed' });
  });
});
