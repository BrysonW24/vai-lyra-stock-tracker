/**
 * A stand-in database for the Changes Lyra made tests: rows in memory, the filters these routes use,
 * one unique rule (a reader watches a name once), and a table that can be missing, the way a database
 * without migration 118 answers.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export type Row = Record<string, unknown>;
type Result = { data: unknown; error: { code?: string; message: string } | null };

interface Query extends PromiseLike<Result> {
  select(columns?: string): Query;
  insert(rows: Row[]): Query;
  update(values: Row): Query;
  delete(): Query;
  eq(column: string, value: unknown): Query;
  in(column: string, values: unknown[]): Query;
  is(column: string, value: null): Query;
  order(column: string, options?: { ascending?: boolean }): Query;
  limit(count: number): Query;
  single(): Promise<Result>;
  maybeSingle(): Promise<Result>;
}

export interface FakeDb {
  tables: Record<string, Row[]>;
  /** Tables the database does not have yet. */
  missing: Set<string>;
  /** Tables whose rows this reader has no policy to delete. */
  undeletable: Set<string>;
  client: SupabaseClient;
}

export function fakeDb(userId = 'u1', seed: Record<string, Row[]> = {}): FakeDb {
  const tables: Record<string, Row[]> = { ...seed };
  const missing = new Set<string>();
  const undeletable = new Set<string>();
  let made = 0;

  const from = (table: string): Query => {
    const filters: Array<(row: Row) => boolean> = [];
    let action: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let values: Row = {};
    let written: Row[] = [];
    let failed: Result['error'] = null;
    let sort: { column: string; ascending: boolean } | null = null;
    let most = Infinity;

    const run = (): Result => {
      if (missing.has(table)) return { data: null, error: { code: 'PGRST205', message: `Could not find the table 'public.${table}' in the schema cache` } };
      if (failed) return { data: null, error: failed };
      const rows = (tables[table] ??= []);
      if (action === 'insert') return { data: written, error: null };
      let found = rows.filter((row) => filters.every((keep) => keep(row)));
      if (action === 'update') {
        found.forEach((row) => Object.assign(row, values));
        return { data: found, error: null };
      }
      if (action === 'delete') {
        // As row security answers a delete with no policy for it: nothing goes, and no error says so.
        if (!undeletable.has(table)) tables[table] = rows.filter((row) => !found.includes(row));
        return { data: null, error: null };
      }
      if (sort) {
        const { column, ascending } = sort;
        found = [...found].sort((a, b) => (String(a[column]) < String(b[column]) ? -1 : 1) * (ascending ? 1 : -1));
      }
      return { data: found.slice(0, most), error: null };
    };

    const query: Query = {
      select: () => query,
      insert: (rows) => {
        action = 'insert';
        if (missing.has(table)) return query;
        const into = (tables[table] ??= []);
        for (const row of rows) {
          if (table === 'watchlist_items' && into.some((r) => r.user_id === row.user_id && r.symbol === row.symbol)) {
            failed = { code: '23505', message: 'duplicate key value violates unique constraint' };
            return query;
          }
        }
        // Each write a millisecond after the last, so newest-first is never a tie.
        written = rows.map((row) => ({ id: `${table}-${++made}`, created_at: new Date(Date.now() + made).toISOString(), undone_at: null, ...row }));
        into.push(...written);
        return query;
      },
      update: (next) => {
        action = 'update';
        values = next;
        return query;
      },
      delete: () => ((action = 'delete'), query),
      eq: (column, value) => (filters.push((row) => row[column] === value), query),
      in: (column, list) => (filters.push((row) => list.includes(row[column])), query),
      is: (column, value) => (filters.push((row) => (row[column] ?? null) === value), query),
      order: (column, options) => ((sort = { column, ascending: options?.ascending !== false }), query),
      limit: (count) => ((most = count), query),
      single: async () => {
        const result = run();
        return { data: Array.isArray(result.data) ? (result.data[0] ?? null) : result.data, error: result.error };
      },
      maybeSingle: async () => {
        const result = run();
        return { data: Array.isArray(result.data) ? (result.data[0] ?? null) : result.data, error: result.error };
      },
      then: (done, fail) => Promise.resolve(run()).then(done, fail),
    };
    return query;
  };

  const client = { auth: { getUser: async () => ({ data: { user: { id: userId } }, error: null }) }, from } as unknown as SupabaseClient;
  return { tables, missing, undeletable, client };
}
