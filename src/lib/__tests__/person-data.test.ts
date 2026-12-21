import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { erasePerson, exportPerson, LINKED_TABLES, PERSON_TABLES } from '@/lib/person-data';
import { PAIRING_CHANNEL_LABEL } from '@/lib/notifications/telegram-pairing';
import { CircleStore } from '@/lib/circle/store';
import { fakeRedis as circleRedis } from '@/lib/circle/__tests__/fake-redis';

/** Every table a migration gives a user id, or a link to a person. */
function tablesNamingAPerson(): string[] {
  const found = new Set<string>();
  const names = /(^|\n)\s*(add column (if not exists )?)?user_id\b|references\s+(public\.(profiles|people)|auth\.users)/i;
  for (const file of readdirSync('supabase/migrations').filter((name) => name.endsWith('.sql'))) {
    const sql = readFileSync(`supabase/migrations/${file}`, 'utf8').replace(/--[^\n]*/g, '');
    for (const [, table, body] of sql.matchAll(/create table (?:if not exists )?(?:public\.)?(\w+)\s*\(([\s\S]*?)\n\s*\);/gi)) {
      if (names.test(body!)) found.add(table!);
    }
    for (const [, table, column] of sql.matchAll(/alter table (?:if exists )?(?:public\.)?(\w+)\s+(add column [^;]*);/gi)) {
      if (names.test(column!)) found.add(table!);
    }
  }
  return [...found].sort();
}

describe('the list of what is held about a person', () => {
  it('has every table a migration links to a person', () => {
    const listed = new Set([...PERSON_TABLES, ...LINKED_TABLES].map((entry) => entry.table));
    const missing = tablesNamingAPerson().filter((table) => !listed.has(table));
    expect(missing, 'add these to PERSON_TABLES in src/lib/person-data.ts').toEqual([]);
    expect(tablesNamingAPerson().length).toBeGreaterThan(40);
  });
});

type Rows = Record<string, Array<Record<string, unknown>>>;

/** A database that records what it was asked to delete, with some tables not applied. */
function fakeAdmin(rows: Rows, log: string[], fail?: string) {
  const missing = new Set(['holding_plans', 'trade_reasons', 'person_facts']);
  const from = (table: string) => {
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    let deleting = false;
    const result = () => {
      if (missing.has(table)) return { data: null, error: { code: 'PGRST205', message: 'no such table' } };
      if (table === fail && deleting) return { data: null, error: { code: '23503', message: 'blocked' } };
      const data = (rows[table] ?? []).filter((row) => filters.every((keep) => keep(row)));
      if (deleting) log.push(`delete ${table}`);
      return { data, error: null };
    };
    const query: Record<string, unknown> = {
      select: () => query,
      delete: () => ((deleting = true), query),
      eq: (column: string, value: unknown) => (filters.push((row) => row[column] === value), query),
      in: (column: string, values: unknown[]) => (filters.push((row) => values.includes(row[column])), query),
      not: (column: string) => (filters.push((row) => row[column] != null), query),
      order: () => query,
      limit: () => query,
      range: () => query,
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve),
    };
    return query;
  };
  const auth = { admin: { deleteUser: async () => (log.push('delete account'), { error: null }) } };
  return { from, auth } as unknown as SupabaseClient;
}

const rows: Rows = {
  notification_channels: [
    { user_id: 'me', channel_type: 'telegram', channel_label: PAIRING_CHANNEL_LABEL, destination: '111', verified_at: 'x' },
    { user_id: 'me', channel_type: 'telegram', channel_label: null, destination: '999', verified_at: 'x' },
    { user_id: 'me', channel_type: 'slack', destination: 'https://hooks.slack.com/services/T/B/secret' },
  ],
  briefing_subscribers: [
    { id: 's1', user_id: null, email: 'me@example.com', token: 'abc' },
    { id: 's2', user_id: null, email: 'someone@example.com', token: 'def' },
  ],
  notification_deliveries: [{ id: 'd1', user_id: 'me' }],
};

function fakeRedis(commands: string[][]) {
  return async (command: (string | number)[]) => {
    commands.push(command.map(String));
    if (command[0] === 'LRANGE' && command[1] === 'lyra:circle:feedback') {
      return [JSON.stringify({ chatId: '111', text: 'mine' }), JSON.stringify({ chatId: '222', text: 'theirs' })];
    }
    return command[0] === 'GET' ? null : [];
  };
}

const me = { userId: 'me', email: 'me@example.com' };

describe('erasing an account', () => {
  it('clears what the database would keep, then the account last', async () => {
    const log: string[] = [];
    const commands: string[][] = [];
    await erasePerson(fakeAdmin(rows, log), me, { redis: fakeRedis(commands), sharedStore: true });
    for (const table of ['api_usage_logs', 'community_ideas', 'notification_engagements', 'briefing_subscribers', 'content_feedback']) {
      expect(log).toContain(`delete ${table}`);
    }
    expect(log.at(-1)).toBe('delete account');
    expect(JSON.stringify(commands)).toContain('lyra:msg:once:traded:d1');
  });

  it('keeps the account when a step fails, so asking again can finish', async () => {
    const log: string[] = [];
    await expect(erasePerson(fakeAdmin(rows, log, 'community_ideas'), me, { redis: fakeRedis([]), sharedStore: true })).rejects.toThrow('community_ideas');
    expect(log).not.toContain('delete account');
  });
});

describe('exporting an account', () => {
  it('gives their records with secrets blanked and skips tables that do not exist', async () => {
    const result = await exportPerson(fakeAdmin(rows, []), me, { redis: fakeRedis([]), sharedStore: true });
    expect(result.tables.briefing_subscribers).toEqual([{ id: 's1', user_id: null, email: 'me@example.com', token: '(kept secret)' }]);
    expect(JSON.stringify(result.tables)).not.toContain('hooks.slack.com');
    expect(result.tables).not.toHaveProperty('holding_plans');
    expect(result.incomplete).toEqual([]);
  });
});

describe('a confirmed chat', () => {
  const proven: Rows = {
    ...rows,
    telegram_chat_proofs: [
      { chat_id: '111', user_id: 'me' },
      { chat_id: '222', user_id: 'someone else' },
    ],
  };

  it('is in the download and the deletion, and only that chat', async () => {
    const result = await exportPerson(fakeAdmin(proven, []), me, { redis: fakeRedis([]), sharedStore: true });
    expect(result.circle).toEqual([expect.objectContaining({ chatId: '111', feedback: [{ chatId: '111', text: 'mine' }] })]);
    const commands: string[][] = [];
    await erasePerson(fakeAdmin(proven, []), me, { redis: fakeRedis(commands), sharedStore: true });
    expect(JSON.stringify(commands)).toContain('lyra:circle:member:111');
    expect(commands.filter((c) => c[0] === 'LREM').map((c) => c[3])).toEqual([JSON.stringify({ chatId: '111', text: 'mine' })]);
    expect(JSON.stringify(commands)).not.toMatch(/222|999/);
  });
});

describe('a channel on the account is not a confirmed detail', () => {
  const withOthers: Rows = {
    ...rows,
    briefing_subscribers: [...rows.briefing_subscribers!, { id: 's3', user_id: null, email: null, telegram_chat_id: '111' }],
  };

  it('puts nothing held under that chat in the download', async () => {
    const commands: string[][] = [];
    const result = await exportPerson(fakeAdmin(withOthers, []), me, { redis: fakeRedis(commands), sharedStore: true });
    expect(result.circle).toEqual([]);
    expect(result.tables.briefing_subscribers!.map((row) => row.id)).toEqual(['s1']);
    expect(commands).toEqual([]);
  });

  it('deletes nothing held under that chat', async () => {
    const commands: string[][] = [];
    const deleted: unknown[] = [];
    const admin = fakeAdmin(withOthers, []);
    const from = admin.from.bind(admin);
    (admin as unknown as { from: (table: string) => unknown }).from = (table: string) => {
      const query = from(table) as unknown as { in: (column: string, values: unknown[]) => unknown };
      const within = query.in;
      query.in = (column, values) => (deleted.push([table, column, values]), within(column, values));
      return query;
    };
    await erasePerson(admin, me, { redis: fakeRedis(commands), sharedStore: true });
    expect(commands).toEqual([['DEL', 'lyra:msg:once:traded:d1']]);
    expect(JSON.stringify(deleted)).not.toMatch(/111|999|reader_ref|s3/);
  });

  it('includes the last short read kept for the chat, and nobody else’s', async () => {
    const { redis } = circleRedis();
    const store = new CircleStore(redis, null);
    await store.saveShortRead('111', { html: '<b>mine</b>', shown: [{ at: 1, readId: 'm20261204', keys: ['a'] }] });
    await store.saveShortRead('222', { html: '<b>theirs</b>', shown: [] });
    const confirmed = { ...rows, telegram_chat_proofs: [{ chat_id: '111', user_id: 'me' }] };
    const result = await exportPerson(fakeAdmin(confirmed, []), me, { redis, sharedStore: true });
    expect(result.circle).toEqual([expect.objectContaining({ chatId: '111', lastRead: { html: '<b>mine</b>', shown: [{ at: 1, readId: 'm20261204', keys: ['a'] }] } })]);
    expect(JSON.stringify(result.circle)).not.toContain('theirs');
  });

  it("gives the reader's own thumbs on circle reads and nobody else's", async () => {
    const { redis, commands } = circleRedis();
    const store = new CircleStore(redis, null);
    await store.rate('m20261204', '111', 'u');
    await store.rate('e20261204', '111', 'd');
    await store.rate('m20261204', '222', 'd');
    await store.rate('m20261205', '222', 'u');
    commands.length = 0;
    const confirmed = { ...rows, telegram_chat_proofs: [{ chat_id: '111', user_id: 'me' }] };
    const result = await exportPerson(fakeAdmin(confirmed, []), me, { redis, sharedStore: true });
    expect(result.circle).toEqual([
      expect.objectContaining({
        chatId: '111',
        ratings: [
          { readId: 'e20261204', rating: 'down' },
          { readId: 'm20261204', rating: 'up' },
        ],
      }),
    ]);
    expect(JSON.stringify(commands)).not.toContain('222');
    expect(commands.map((command) => command[0])).not.toContain('HGETALL');
  });
});

describe('the linked person record', () => {
  const linked: Rows = {
    ...rows,
    people: [
      { id: 'p-me', auth_user_id: 'me' },
      { id: 'p-address', auth_user_id: null },
      { id: 'p-chat', auth_user_id: null },
      { id: 'p-other', auth_user_id: 'someone' },
    ],
    identities: [
      { id: 'i1', person_id: 'p-me', kind: 'account', value: 'me' },
      { id: 'i2', person_id: 'p-address', kind: 'email', value: 'me@example.com' },
      // Someone else's records, with and without an account.
      { id: 'i3', person_id: 'p-chat', kind: 'telegram', value: '111' },
      { id: 'i4', person_id: 'p-other', kind: 'email', value: 'someone@example.com' },
    ],
    circle_members: [{ person_id: 'p-chat', chat_id: '111', name: 'Stranger' }],
  };
  const local = { redis: fakeRedis([]), sharedStore: false };

  it('is in the download: the account\'s own, and one holding the confirmed address', async () => {
    const result = await exportPerson(fakeAdmin(linked, []), me, local);
    expect(result.tables.people!.map((row) => row.id)).toEqual(['p-me', 'p-address']);
    expect(result.tables.identities!.map((row) => row.id)).toEqual(['i1', 'i2']);
  });

  it('gets and deletes nothing of a record that only a chat id points at', async () => {
    const theirs: Rows = { ...linked, people: linked.people!.filter((row) => row.id !== 'p-address'), identities: linked.identities!.filter((row) => row.id !== 'i2') };
    const result = await exportPerson(fakeAdmin(theirs, []), me, local);
    expect(result.tables.people!.map((row) => row.id)).toEqual(['p-me']);
    expect(result.tables.identities!.map((row) => row.id)).toEqual(['i1']);
    expect(result.tables.circle_members).toBeUndefined();
    const log: string[] = [];
    await erasePerson(fakeAdmin(theirs, log), me, local);
    expect(log).not.toContain('delete people');
    expect(log.at(-1)).toBe('delete account');
  });

  it('takes the record holding the confirmed address when the account is deleted, and only with a confirmed address', async () => {
    const log: string[] = [];
    await erasePerson(fakeAdmin(linked, log), me, local);
    expect(log).toContain('delete people');
    const unconfirmed: string[] = [];
    await erasePerson(fakeAdmin(linked, unconfirmed), { userId: 'me', email: null }, local);
    expect(unconfirmed).not.toContain('delete people');
  });
});

describe('what the download says it leaves out', () => {
  it('names a chat that was sent STOP', async () => {
    const result = await exportPerson(fakeAdmin(rows, []), me, { redis: fakeRedis([]), sharedStore: true });
    expect(result.notIncluded).toContain('including one where you sent STOP');
  });
});
