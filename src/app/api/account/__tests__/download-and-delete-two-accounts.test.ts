/**
 * Download my data and Delete my account, called at their own addresses by two made-up accounts that share one
 * made-up database. Only the caller's records come out, only the caller's records go, and a caller with no sign-in
 * gets nothing and removes nothing. No real account or database is touched.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PERSON_TABLES } from '@/lib/person-data';

type Row = Record<string, unknown>;
const A = { id: 'account-aaaa', email: 'reader-a@example.test', email_confirmed_at: '2026-12-01T00:00:00Z' };
const B = { id: 'account-bbbb', email: 'reader-b@example.test', email_confirmed_at: '2026-12-01T00:00:00Z' };

/** The made-up database: every table that holds something about a person, with one record for each account. */
const db = vi.hoisted(() => ({ tables: {} as Record<string, Array<Record<string, unknown>>>, users: [] as string[], caller: null as null | { id: string; email: string; email_confirmed_at: string } }));

/** One query, filtered and deleted for real, so a read or a delete with the wrong filter shows. */
function from(table: string) {
  const filters: Array<(row: Row) => boolean> = [];
  let deleting = false;
  let first = 0;
  let last = Number.POSITIVE_INFINITY;
  const run = () => {
    const rows = db.tables[table] ?? [];
    const hit = rows.filter((row) => filters.every((keep) => keep(row)));
    if (deleting) db.tables[table] = rows.filter((row) => !hit.includes(row));
    return hit.slice(first, last + 1);
  };
  const query: Record<string, unknown> = {
    select: () => query,
    delete: () => ((deleting = true), query),
    eq: (column: string, value: unknown) => (filters.push((row) => row[column] === value), query),
    in: (column: string, values: unknown[]) => (filters.push((row) => values.includes(row[column])), query),
    not: (column: string) => (filters.push((row) => row[column] != null), query),
    order: () => query,
    limit: (count: number) => ((last = first + count - 1), query),
    range: (start: number, end: number) => ((first = start), (last = end), query),
    maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(resolve),
  };
  return query;
}

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({ from, auth: { getUser: async () => ({ data: { user: db.caller } }) } }),
}));
vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdminClient: () => ({
    from,
    auth: {
      admin: {
        // Removing the account takes what the database is set to remove with it, as the real one does.
        deleteUser: async (id: string) => {
          db.users = db.users.filter((user) => user !== id);
          for (const { table, column, erase } of PERSON_TABLES) {
            if (erase === 'cascade') db.tables[table] = (db.tables[table] ?? []).filter((row) => row[column] !== id);
          }
          return { error: null };
        },
      },
    },
  }),
}));
// The reflection is worked out from the same records and has its own tests.
vi.mock('@/lib/twin/repo', () => ({ loadTwinReflection: async () => null }));

import { DELETE } from '../route';
import { GET as download } from '../export/route';

const note = (id: string) => `kept for ${id}`;
/** Every record in the database that names this account, by any of the ways one can. */
const held = (account: typeof A) =>
  Object.entries(db.tables).flatMap(([table, rows]) => rows.filter((row) => JSON.stringify(row).includes(account.id) || JSON.stringify(row).includes(account.email)).map(() => table));

beforeEach(() => {
  db.caller = null;
  db.users = [A.id, B.id];
  db.tables = {};
  for (const { table, column } of PERSON_TABLES) {
    db.tables[table] = [A, B].map((account) => ({ id: `${table}:${account.id}`, [column]: account.id, note: note(account.id) }));
  }
  // An emailed subscription made without signing in, found by the confirmed address.
  db.tables.briefing_subscribers = [
    ...(db.tables.briefing_subscribers ?? []),
    ...[A, B].map((account) => ({ id: `emailed:${account.id}`, user_id: null, email: account.email, token: `token-${account.id}`, note: note(account.id) })),
  ];
});

describe('Download my data', () => {
  it("gives the caller's own records from every table, and nothing of the other account", async () => {
    db.caller = A;
    const res = await download();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Disposition')).toContain('attachment');
    const text = await res.text();
    const file = JSON.parse(text) as { userId: string; email: string; everything: Record<string, Row[]>; incomplete: string[] };

    expect(file.userId).toBe(A.id);
    expect(file.email).toBe(A.email);
    expect(file.incomplete).toEqual([]);
    for (const { table, column } of PERSON_TABLES) {
      const rows = file.everything[table] ?? [];
      expect(rows.length, table).toBeGreaterThan(0);
      if (table !== 'briefing_subscribers') expect(rows.map((row) => row[column]), table).toEqual([A.id]);
    }
    // The emailed subscription comes too, with its secret blanked.
    expect(file.everything.briefing_subscribers?.map((row) => row.id).sort()).toEqual([`briefing_subscribers:${A.id}`, `emailed:${A.id}`].sort());
    expect(text).not.toContain(`token-${A.id}`);
    // Nothing of the other account, by id, address or record.
    expect(text).not.toContain(B.id);
    expect(text).not.toContain(B.email);
    expect(text).not.toContain(note(B.id));
  });

  it('gives a caller with no sign-in nothing', async () => {
    const res = await download();
    expect(res.status).toBe(401);
    const text = await res.text();
    for (const account of [A, B]) {
      expect(text).not.toContain(account.id);
      expect(text).not.toContain(note(account.id));
    }
  });
});

describe('Delete my account', () => {
  it("removes the caller's account and every record of it, and leaves the other account whole", async () => {
    const before = held(B);
    expect(held(A).length).toBe(before.length);
    db.caller = A;
    const res = await DELETE();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, deleted: true });

    expect(db.users).toEqual([B.id]);
    expect(held(A)).toEqual([]);
    expect(held(B)).toEqual(before);

    // The other account's download is as full as it was.
    db.caller = B;
    const file = (await (await download()).json()) as { everything: Record<string, Row[]> };
    for (const { table } of PERSON_TABLES) expect((file.everything[table] ?? []).length, table).toBeGreaterThan(0);
  });

  it('removes nothing for a caller with no sign-in', async () => {
    const before = [held(A), held(B)];
    const res = await DELETE();
    expect(res.status).toBe(401);
    expect(db.users).toEqual([A.id, B.id]);
    expect([held(A), held(B)]).toEqual(before);
  });
});
