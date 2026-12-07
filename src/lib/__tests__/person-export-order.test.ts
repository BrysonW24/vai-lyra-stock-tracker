/** A table paged by a column it does not have must never drop out of the export unnoticed. */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { exportPerson, orderColumn, PERSON_TABLES } from '@/lib/person-data';

type Rows = Record<string, Array<Record<string, unknown>>>;

/** A database that, like Postgres, refuses to sort by a column the table does not have. */
function database(rows: Rows) {
  const from = (table: string) => {
    let bad = false;
    const query: Record<string, unknown> = {
      select: () => query,
      eq: () => query,
      in: () => query,
      not: () => query,
      range: () => query,
      order: (column: string) => ((bad = Boolean(rows[table]?.length) && !(column in rows[table]![0]!)), query),
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve(bad ? { data: null, error: { code: '42703', message: 'no such column' } } : { data: rows[table] ?? [], error: null }).then(resolve),
    };
    return query;
  };
  return { from } as unknown as SupabaseClient;
}

const me = { userId: 'me', email: null };

describe('the account export', () => {
  it('holds the holding plans and trade reasons', async () => {
    const out = await exportPerson(
      database({
        holding_plans: [{ user_id: 'me', symbol: 'NVDA', reason: 'Data centre demand', level: 100, review_date: null, updated_at: 'x' }],
        trade_reasons: [{ trade_log_id: 't1', user_id: 'me', reason: 'Bought the dip', engine_score: 61, engine_status: 'watch', created_at: 'x' }],
      }),
      me,
      { sharedStore: false },
    );
    expect(out.tables.holding_plans).toEqual([expect.objectContaining({ symbol: 'NVDA', reason: 'Data centre demand' })]);
    expect(out.tables.trade_reasons).toEqual([expect.objectContaining({ reason: 'Bought the dip' })]);
    expect(out.incomplete).toEqual([]);
  });

  it('says a table it could not read is incomplete', async () => {
    const out = await exportPerson(database({ watchlist_items: [{ user_id: 'me', symbol: 'AMD' }] }), me, { sharedStore: false });
    expect(out.incomplete).toEqual(['watchlist_items']);
  });

  it('pages every table by a column its migration gives it', () => {
    const sql = readdirSync('supabase/migrations')
      .filter((name) => name.endsWith('.sql'))
      .map((name) => readFileSync(`supabase/migrations/${name}`, 'utf8').replace(/--[^\n]*/g, ''))
      .join('\n');
    const lacking = PERSON_TABLES.filter(({ table }) => {
      const body = new RegExp(`create table (?:if not exists )?(?:public\\.)?${table}\\s*\\(([\\s\\S]*?)\\n\\s*\\);`, 'i').exec(sql)?.[1];
      return body !== undefined && !new RegExp(`(^|\\n|,)\\s*${orderColumn(table)}\\s`, 'i').test(body);
    }).map(({ table }) => table);
    expect(lacking, 'give these an order column in src/lib/person-data.ts').toEqual([]);
  });
});
