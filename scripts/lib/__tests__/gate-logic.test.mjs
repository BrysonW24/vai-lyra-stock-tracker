import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  versionFrom,
  semverCmp,
  isShippablePath,
  shippableChanges,
  versionPrefix,
  duplicateVersionPrefixes,
  createTableColumns,
  parseMigrationSchema,
  normalizePgType,
  databaseRunway,
  runwayLine,
} from '../gate-logic.mjs';

/**
 * 2026-07-27 audit V15: the quality gates enforce the codebase, but nothing pinned the gates
 * themselves - a gate that silently regressed to always-pass (a SQL-parsing regex that stops
 * matching, a semver compare that stops ordering) would not be caught by anything. These are the
 * "who watches the watchers" self-tests: each asserts the shared detection logic goes RED on the
 * exact failure class the gate exists to catch, and GREEN on the clean case.
 */

describe('check-version-bump: version detection', () => {
  it('extracts RELEASES[0].version, null on garbage', () => {
    expect(versionFrom("export const RELEASES = [\n  { version: '0.87.0', date: 'x' },")).toBe('0.87.0');
    expect(versionFrom('no releases here')).toBeNull();
  });

  it('RED on a downgrade: semverCmp flags a version that moves backwards', () => {
    // The 2026-07-17 incident: 0.43.1 prepended while origin/main carried 0.44.0.
    expect(semverCmp('0.43.1', '0.44.0')).toBeLessThan(0); // backwards -> gate blocks
    expect(semverCmp('0.88.0', '0.87.0')).toBeGreaterThan(0); // forwards -> allowed
    expect(semverCmp('0.87.0', '0.87.0')).toBe(0); // unchanged
  });
});

describe('check-version-bump: shippable-change detection', () => {
  it('RED: a product-code change is shippable and must carry a version bump', () => {
    expect(isShippablePath('src/lib/data.ts')).toBe(true);
    expect(isShippablePath('supabase/migrations/055_x.sql')).toBe(true);
    expect(isShippablePath('workers/stock_scanner/main.py')).toBe(true);
    expect(isShippablePath('next.config.js')).toBe(true);
  });

  it('GREEN: tests and docs are NOT shippable (they never reach a user)', () => {
    expect(isShippablePath('src/lib/__tests__/data.test.ts')).toBe(false);
    expect(isShippablePath('tests/paper-bot.test.ts')).toBe(false);
    expect(isShippablePath('src/lib/data.spec.ts')).toBe(false);
    expect(isShippablePath('README.md')).toBe(false);
    expect(isShippablePath('docs/x.md')).toBe(false);
  });

  it('shippableChanges keeps only the product files from a mixed change set', () => {
    const changed = ['src/lib/data.ts', 'src/lib/__tests__/data.test.ts', 'README.md', 'sql/seed.sql'];
    expect(shippableChanges(changed)).toEqual(['src/lib/data.ts', 'sql/seed.sql']);
  });
});

describe('check-migrations: duplicate-version-prefix detection', () => {
  it('RED on two files sharing a version prefix (the 036 x2 incident)', () => {
    const dups = duplicateVersionPrefixes(['036_chat_turns.sql', '036_events_ipos.sql', '037_x.sql']);
    expect(dups).toHaveLength(1);
    expect(dups[0][0]).toBe('036');
  });

  it('GREEN on a clean, uniquely-numbered set', () => {
    expect(duplicateVersionPrefixes(['001_a.sql', '002_b.sql', '003_c.sql'])).toHaveLength(0);
  });

  it('versionPrefix reads the leading number, null when absent', () => {
    expect(versionPrefix('054_learning_ledgers.sql')).toBe('054');
    expect(versionPrefix('no_number.sql')).toBeNull();
  });
});

describe('check-migrations: table-shape-collision detection (the SQL parser)', () => {
  it('parses a CREATE TABLE into its column names (RED if the regex ever stops matching)', () => {
    const [[table, cols]] = createTableColumns(
      'create table if not exists public.foo (\n id uuid primary key,\n user_id uuid,\n amount numeric\n);',
    );
    expect(table).toBe('foo');
    expect(cols).toEqual(['id', 'user_id', 'amount']);
  });

  it('surfaces disagreeing column sets for the same table (the company_events collision class)', () => {
    const a = new Set(createTableColumns('create table company_events (symbol text, event_time timestamptz);')[0][1]);
    const b = new Set(createTableColumns('create table company_events (event_id uuid, event_date date, ticker text);')[0][1]);
    const onlyA = [...a].filter((c) => !b.has(c));
    const onlyB = [...b].filter((c) => !a.has(c));
    // A real collision: the two definitions do NOT agree on columns -> the gate must fail on it.
    expect(onlyA.length + onlyB.length).toBeGreaterThan(0);
  });

  it('does NOT flag an identical re-declaration (harmless idempotent create)', () => {
    const a = new Set(createTableColumns('create table foo (id uuid, name text);')[0][1]);
    const b = new Set(createTableColumns('create table if not exists foo (id uuid, name text);')[0][1]);
    const onlyA = [...a].filter((c) => !b.has(c));
    const onlyB = [...b].filter((c) => !a.has(c));
    expect(onlyA.length + onlyB.length).toBe(0);
  });
});

describe('check-schema-drift: NOT-NULL parser (parseMigrationSchema)', () => {
  it('treats market event details as nullable after migration 097 (row 650)', () => {
    const migrations = [
      '080_market_events.sql',
      '095_source_provenance.sql',
      '097_market_events_kinds.sql',
    ].map((name) => readFileSync(new URL(`../../../supabase/migrations/${name}`, import.meta.url), 'utf8'));
    const detailColumns = ['direction', 'move_pct', 'threshold_pct', 'strength'];
    const before = parseMigrationSchema(migrations.slice(0, 2).join('\n'));
    const after = parseMigrationSchema(migrations.join('\n'));

    for (const column of detailColumns) {
      expect(before.notNull.get('market_events').has(column)).toBe(true);
      expect(after.tables.get('market_events').has(column)).toBe(true);
      expect(after.notNull.get('market_events').has(column)).toBe(false);
    }
    expect(after.notNull.get('market_events').has('session_date')).toBe(true);
  });

  it('marks a column declared NOT NULL (and a primary key) but not a plain column', () => {
    const { tables, notNull } = parseMigrationSchema(
      'create table foo (\n id uuid primary key,\n user_id uuid not null,\n note text\n);',
    );
    expect([...tables.get('foo')]).toEqual(['id', 'user_id', 'note']);
    expect(notNull.get('foo').has('id')).toBe(true); // primary key is implicitly NOT NULL
    expect(notNull.get('foo').has('user_id')).toBe(true);
    expect(notNull.get('foo').has('note')).toBe(false);
  });

  it('reads a rule spread over several lines as a rule, never as columns (company_values)', () => {
    const migration = readFileSync(new URL('../../../supabase/migrations/135_company_values.sql', import.meta.url), 'utf8');
    const columns = [
      'symbol', 'tried_at', 'read_at', 'price_at_read', 'profit_usd', 'profit_from', 'profit_to', 'no_profit_reason',
      'diluted_shares', 'diluted_to', 'cover_shares', 'cover_on', 'no_value_reason',
    ];
    const { tables, notNull } = parseMigrationSchema(migration);
    expect([...tables.get('company_values')]).toEqual(columns);
    expect([...notNull.get('company_values')]).toEqual(['symbol', 'tried_at']);
    expect(createTableColumns(migration)).toEqual([['company_values', columns]]);
  });

  it('splits at the commas between columns, not at those in brackets, quotes or comments', () => {
    const sql =
      "create table foo (id uuid primary key, kind text check (kind in ('a, b', 'it''s (c')),\n" +
      '  -- the price, in dollars (not cents\n' +
      '  price numeric(10, 2)\n    not null,\n' +
      '  unique (id,\n    kind));\ncreate table bar (id uuid);';
    const { tables, notNull, types } = parseMigrationSchema(sql);
    expect([...tables.get('foo')]).toEqual(['id', 'kind', 'price']);
    expect([...notNull.get('foo')]).toEqual(['id', 'price']); // a `not null` on the next line still counts
    expect(types.get('foo').get('price')).toBe('numeric');
    expect(createTableColumns(sql)).toEqual([['foo', ['id', 'kind', 'price']], ['bar', ['id']]]);
  });

  it('honors add column NOT NULL and set/drop not null in order', () => {
    const { notNull } = parseMigrationSchema(
      'create table foo (id uuid);\n' +
        'alter table foo add column amount numeric not null;\n' +
        'alter table foo alter column id set not null;\n' +
        'alter table foo alter column amount drop not null;',
    );
    expect(notNull.get('foo').has('id')).toBe(true); // set not null applied
    expect(notNull.get('foo').has('amount')).toBe(false); // added NOT NULL, then dropped
  });

  it('first-create-wins: a second `if not exists` create does NOT add NOT NULL (the collision guard)', () => {
    // company_events class: 014 wins, 036 is a no-op - 036's NOT NULL must not create false drift.
    const { notNull } = parseMigrationSchema(
      'create table company_events (symbol text, event_time timestamptz);\n' +
        'create table if not exists company_events (event_id uuid not null, event_date date not null);',
    );
    expect(notNull.has('company_events')).toBe(false); // no column from the winning create was NOT NULL
  });

  it('does not misread a REFERENCES ... set null clause as a NOT NULL declaration', () => {
    const { notNull } = parseMigrationSchema(
      'create table foo (id uuid, parent uuid references bar(id) on delete set null);',
    );
    expect(notNull.has('foo')).toBe(false);
  });
});

describe('check-schema-drift: normalizePgType (type-drift base-type mapping)', () => {
  it('maps common migration types to their information_schema data_type spelling', () => {
    expect(normalizePgType('uuid not null')).toBe('uuid');
    expect(normalizePgType('timestamptz default now()')).toBe('timestamp with time zone');
    expect(normalizePgType('numeric(10,2) default 0')).toBe('numeric');
    expect(normalizePgType('varchar(255)')).toBe('character varying');
    expect(normalizePgType('int8')).toBe('bigint');
    expect(normalizePgType('boolean default false')).toBe('boolean');
  });

  it('returns null (SKIP) for serial, arrays, and unknown / user-defined types so they never false-positive', () => {
    expect(normalizePgType('bigserial primary key')).toBeNull();
    expect(normalizePgType('text[]')).toBeNull();
    expect(normalizePgType('my_custom_enum not null')).toBeNull();
    expect(normalizePgType('')).toBeNull();
  });
});

describe('check-data-economics: how long the database has', () => {
  const MB = 1024 * 1024;
  // 277 MB today. One table adds 700 rows a week at 10 kB a row (1 MB a day); one adds nothing.
  const tables = [
    { bytes: 100 * MB, rows: 100 * 1024 / 10, rows_7d: 7 * 1024 / 10 },
    { bytes: 50 * MB, rows: 1000, rows_7d: 0 },
    { bytes: 0, rows: 0, rows_7d: 0 },
  ];

  it('counts the days to the act-now line and to the limit from the last week of rows', () => {
    const runway = databaseRunway(277 * MB, tables, 300, 500);
    expect(runway.mbPerDay).toBeCloseTo(1, 5);
    expect(runway).toMatchObject({ daysToFail: 23, daysToLimit: 223 });
    expect(runwayLine(277, runway, 300, 500)).toBe(
      'database 277 MB of 500 MB, growing about 1.0 MB a day before trims: about 23 days to the 300 MB act-now line, about 223 days to the 500 MB limit',
    );
  });

  it('says a line is passed, never a negative count', () => {
    const runway = databaseRunway(310 * MB, tables, 300, 500);
    expect(runway.daysToFail).toBe(0);
    expect(runwayLine(310, runway, 300, 500)).toContain('past the 300 MB act-now line, about 190 days to the 500 MB limit');
  });

  it('gives no date when nothing was added, never a made-up one', () => {
    const still = databaseRunway(277 * MB, [{ bytes: 50 * MB, rows: 1000, rows_7d: 0 }], 300, 500);
    expect(still).toEqual({ mbPerDay: 0, daysToFail: null, daysToLimit: null });
    expect(runwayLine(277, still, 300, 500)).toBe('database 277 MB of 500 MB; nothing was added in the last 7 days, so no date to give');
  });
});
