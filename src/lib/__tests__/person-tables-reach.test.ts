/**
 * Table by table: the export reads it and the delete removes it. The stand-in database knows each
 * table's columns from the migrations, and refuses any other column the way Postgres does.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { erasePerson, exportPerson, LINKED_TABLES, PERSON_TABLES } from '@/lib/person-data';

const sql = readdirSync('supabase/migrations')
  .filter((name) => name.endsWith('.sql'))
  .sort()
  .map((name) => readFileSync(`supabase/migrations/${name}`, 'utf8').replace(/--[^\n]*/g, ''))
  .join('\n');

const bodies = (table: string) =>
  [...sql.matchAll(new RegExp(`create table (?:if not exists )?(?:public\\.)?${table}\\s*\\(([\\s\\S]*?)\\n\\s*\\);`, 'gi'))].map((m) => m[1]!);
const alters = (table: string) =>
  [...sql.matchAll(new RegExp(`alter table (?:if exists )?(?:only )?(?:public\\.)?${table}\\s+([^;]*);`, 'gi'))].map((m) => m[1]!);

/** The columns the migrations give a table, or null when its migration is not here yet. */
function columns(table: string): string[] | null {
  if (bodies(table).length === 0) return null;
  const created = bodies(table).flatMap((body) => [...body.matchAll(/(?:^|\n|,)[ \t]*"?([a-z_]+)"?[ \t]+[a-z]/g)].map((m) => m[1]!));
  const added = alters(table).flatMap((body) => [...body.matchAll(/add column (?:if not exists )?(\w+)/gi)].map((m) => m[1]!));
  return [...created, ...added];
}

type Failure = { code: string; message: string };

function database(deleted: string[], fail: Record<string, Failure> = {}) {
  const from = (table: string) => {
    const known = columns(table);
    let bad: Failure | null = fail[table] ?? null;
    let deleting = false;
    const need = (column: string) => {
      if (known && !known.includes(column)) bad ??= { code: '42703', message: `${table}.${column} does not exist` };
    };
    const query: Record<string, unknown> = {
      select: () => query,
      delete: () => ((deleting = true), query),
      eq: (column: string) => (need(column), query),
      in: (column: string) => (need(column), query),
      not: (column: string) => (need(column), query),
      order: (column: string) => (need(column), query),
      limit: () => query,
      range: () => query,
      then: (resolve: (value: unknown) => unknown) => {
        if (!bad && deleting) deleted.push(table);
        const data = table === 'notification_channels' || table === 'briefing_subscribers' ? [] : [{ id: 'row', user_id: 'me' }];
        return Promise.resolve(bad ? { data: null, error: bad } : { data, error: null }).then(resolve);
      },
    };
    return query;
  };
  const auth = { admin: { deleteUser: async () => (deleted.push('account'), { error: null }) } };
  return { from, auth } as unknown as SupabaseClient;
}

const me = { userId: 'me', email: 'me@example.com' };
const local = { sharedStore: false };
/** Their rows are empty here on purpose: they are read through their own lookups. */
const LOOKED_UP = new Set(['notification_channels', 'briefing_subscribers']);

describe('every table held about a person', () => {
  it.each(PERSON_TABLES.map((entry) => [entry.table, entry] as const))('%s is exported and deleted', async (table, { column, erase }) => {
    const out = await exportPerson(database([]), me, local);
    expect(out.incomplete).toEqual([]);
    if (!LOOKED_UP.has(table)) expect(out.tables[table]).toBeDefined();

    const deleted: string[] = [];
    await erasePerson(database(deleted), me, local);
    expect(deleted).toContain('account');
    if (erase === 'delete') {
      expect(deleted).toContain(table);
    } else if (columns(table)) {
      // Left to the database, so a migration must say it goes with the account.
      const goes = new RegExp(`\\b${column}\\b[^,;]*references\\s+(public\\.profiles|auth\\.users)\\s*\\(id\\)\\s*on delete cascade|foreign key\\s*\\(${column}\\)\\s*references\\s+(public\\.profiles|auth\\.users)\\s*\\(id\\)\\s*on delete cascade`, 'i');
      expect([...bodies(table), ...alters(table)].some((text) => goes.test(text)), `${table}.${column} has no cascade`).toBe(true);
    }
  });

  it.each(LINKED_TABLES.map((entry) => [entry.table]))('%s is exported and goes with the person record', async (table) => {
    const out = await exportPerson(database([]), me, local);
    expect(out.tables[table]).toBeDefined();
    expect(bodies(table).some((body) => /person_id[^,]*references\s+public\.people\s*\(id\)\s*on delete cascade/i.test(body))).toBe(true);
  });

  it('lists a table it cannot read as incomplete, whatever the error but a missing table', async () => {
    const out = await exportPerson(database([], { holding_plans: { code: '42703', message: 'no column' }, trade_reasons: { code: 'PGRST205', message: 'no table' } }), me, local);
    expect(out.incomplete).toEqual(['holding_plans']);
  });

  it('keeps the account when a delete fails, including on a wrong column', async () => {
    const deleted: string[] = [];
    await expect(erasePerson(database(deleted, { api_usage_logs: { code: '42703', message: 'no column' } }), me, local)).rejects.toThrow('api_usage_logs');
    expect(deleted).not.toContain('account');
  });
});
