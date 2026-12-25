/**
 * Pure detection logic shared by the release-engineering gates (check-version-bump, check-migrations)
 * and their self-tests. Extracted (audit V15) so the gates' load-bearing rules can be pinned red/green
 * in CI - a gate that silently regresses to always-pass (a SQL-parsing regex that stops matching, a
 * semver compare that stops ordering) is exactly the "who watches the watchers" failure these guard.
 *
 * No I/O, no process.exit - the CLI wrappers own reading the repo and exiting.
 */

// ---- version-bump gate ------------------------------------------------------------------------

/** RELEASES[0].version from a version.ts source string, or null if unreadable. */
export function versionFrom(src) {
  return src.match(/export const RELEASES[\s\S]*?\bversion:\s*'([^']+)'/)?.[1] ?? null;
}

/** Numeric semver compare: negative if a < b, 0 if equal, positive if a > b. */
export function semverCmp(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** True if a changed path is user-shippable (and therefore must carry a version bump). */
export function isShippablePath(f) {
  const isProduct =
    /^(src|supabase|workers|public|content|sql|contracts)\//.test(f) ||
    /^(next\.config\.js|Dockerfile|vercel\.json)$/.test(f);
  if (!isProduct) return false;
  // Tests never reach a user, so they never justify a user-facing changelog entry.
  const isTest = /(^|\/)(__tests__|tests)\//.test(f) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(f);
  return !isTest;
}

/** The shippable subset of a changed-file list. */
export function shippableChanges(files) {
  return files.filter(Boolean).filter(isShippablePath);
}

// ---- migration-integrity gate -----------------------------------------------------------------

/** Leading numeric version prefix of a migration filename, or null. */
export function versionPrefix(filename) {
  return filename.match(/^(\d+)/)?.[1] ?? null;
}

/** Group migration filenames by version prefix - any group with >1 file is a duplicate-prefix collision. */
export function duplicateVersionPrefixes(filenames) {
  const byVersion = new Map();
  for (const f of filenames) {
    const v = versionPrefix(f);
    if (!v) continue;
    byVersion.set(v, [...(byVersion.get(v) ?? []), f]);
  }
  return [...byVersion.entries()].filter(([, files]) => files.length > 1);
}

/** Table rules, which sit among the columns and are not columns. */
const TABLE_RULE = /^(unique|primary|foreign|constraint|check|references|exclude|like)\b/i;

/**
 * The columns of a CREATE TABLE whose list opens at index `open`: [{ name, rest }], or null if it never closes.
 *
 * Split at the commas between the columns, as Postgres does, and never by line. A rule may run over several lines, and
 * a reader that goes by line takes its `and`, `case` and `else` for columns (135_company_values.sql, 25 Dec 2026).
 * A comma or a bracket inside quotes or a comment is only text.
 */
export function columnsAt(sql, open) {
  const parts = [''];
  let depth = 0;
  const token = /'(?:[^']|'')*'|"(?:[^"]|"")*"|--[^\n]*|\/\*[\s\S]*?\*\/|[\s\S]/g;
  token.lastIndex = open;
  for (let m = token.exec(sql); m; m = token.exec(sql)) {
    const text = m[0];
    if (/^(--|\/\*)/.test(text)) continue;
    if (text === '(' && ++depth === 1) continue;
    if (text === ')' && --depth === 0) {
      return parts
        .map((part) => part.trim())
        .filter((part) => !TABLE_RULE.test(part))
        .map((part) => part.match(/^([a-z_][a-z0-9_]*)\s+([\s\S]+)$/i))
        .filter(Boolean)
        .map(([, name, rest]) => ({ name: name.toLowerCase(), rest }));
    }
    if (text === ',' && depth === 1) parts.push('');
    else parts[parts.length - 1] += text;
  }
  return null;
}

/**
 * Parse a concatenated migration SQL string into { tables, notNull } - the schema check's core
 * parser (audit V15, now shared + self-tested so a regex regression that stops seeing NOT NULL is
 * caught in CI). tables: Map<table, Set<column>>; notNull: Map<table, Set<column-declared-NOT-NULL>>.
 *
 * Models the parts of DDL that decide nullability: a column's inline `not null` (or primary key), an
 * `add column ... not null`, and `alter column ... set/drop not null` applied in order. Only the FIRST
 * `create table` for a table contributes NOT NULL, because `create table if not exists` makes a later
 * duplicate a silent no-op (so a KNOWN table-shape collision does not produce a false NOT-NULL drift).
 * Pass SQL already concatenated in migration order; comments are stripped internally.
 */
export function parseMigrationSchema(rawSql) {
  const sql = rawSql.replace(/--[^\n]*/g, '');
  const tables = new Map();
  const notNull = new Map();
  const types = new Map(); // table -> Map<col, normalized base type> (only well-known types)
  const created = new Set();
  const addNotNull = (table, col) => {
    if (!notNull.has(table)) notNull.set(table, new Set());
    notNull.get(table).add(col);
  };
  const setType = (table, col, rawType) => {
    const norm = normalizePgType(rawType);
    if (!norm) return; // unknown / user-defined / array: skip so we never false-positive on it
    if (!types.has(table)) types.set(table, new Map());
    if (!types.get(table).has(col)) types.get(table).set(col, norm); // first create wins
  };
  const ensureTable = (table) => {
    if (!tables.has(table)) tables.set(table, new Set());
    return tables.get(table);
  };

  // Walk create-table and alter statements in source order so first-create-wins and set/drop-not-null
  // resolve correctly. A single ordered scan keeps the interleaving faithful to how Postgres applies them.
  const stmt = /create table(?:\s+if not exists)?\s+(?:public\.)?(\w+)\s*\(|alter table\s+(?:public\.)?(\w+)\s+add column(?:\s+if not exists)?\s+([a-z_][a-z0-9_]*)([^;,]*)|alter table\s+(?:public\.)?(\w+)\s+alter column\s+([a-z_][a-z0-9_]*)\s+(set|drop)\s+not\s+null/gi;
  let m;
  while ((m = stmt.exec(sql))) {
    if (m[1]) {
      const table = m[1].toLowerCase();
      const columns = columnsAt(sql, stmt.lastIndex - 1);
      if (columns === null) continue;
      const cols = ensureTable(table);
      const firstCreate = !created.has(table);
      created.add(table);
      for (const { name, rest } of columns) {
        cols.add(name);
        if (firstCreate && /\bnot\s+null\b|\bprimary\s+key\b/i.test(rest)) addNotNull(table, name);
        if (firstCreate) setType(table, name, rest);
      }
    } else if (m[2]) {
      const table = m[2].toLowerCase();
      const col = m[3].toLowerCase();
      ensureTable(table).add(col);
      if (/\bnot\s+null\b/i.test(m[4] ?? '')) addNotNull(table, col);
      setType(table, col, m[4] ?? '');
    } else if (m[5]) {
      const table = m[5].toLowerCase();
      const col = m[6].toLowerCase();
      if (m[7].toLowerCase() === 'set') addNotNull(table, col);
      else notNull.get(table)?.delete(col);
    }
  }
  return { tables, notNull, types };
}

/**
 * Normalise a migration column-type expression to the information_schema.data_type spelling it maps
 * to, or null when the type is unknown / user-defined / an array / a serial pseudo-type - those are
 * SKIPPED rather than compared, so the type-drift check never false-positives on an enum or a serial
 * (audit V15). Conservative by design: it only asserts the well-known base types it can compare safely.
 */
export function normalizePgType(rawType) {
  const s = String(rawType).trim().toLowerCase();
  if (!s || s.includes('[]')) return null; // empty or array -> skip
  if (/^timestamptz\b/.test(s) || /^timestamp\s+with\s+time\s+zone\b/.test(s)) return 'timestamp with time zone';
  if (/^timestamp(\s+without\s+time\s+zone)?\b/.test(s)) return 'timestamp without time zone';
  if (/^double\s+precision\b/.test(s) || /^float8\b/.test(s)) return 'double precision';
  if (/^float4\b/.test(s)) return 'real';
  if (/^character\s+varying(\s*\(\s*\d+\s*\))?\b/.test(s) || /^varchar(\s*\(\s*\d+\s*\))?\b/.test(s)) return 'character varying';
  if (/^int8\b/.test(s)) return 'bigint';
  if (/^int4\b/.test(s)) return 'integer';
  if (/^int2\b/.test(s)) return 'smallint';
  const first = s.match(/^([a-z_]+)/)?.[1];
  const MAP = {
    uuid: 'uuid', text: 'text', boolean: 'boolean', bool: 'boolean',
    bigint: 'bigint', integer: 'integer', int: 'integer', smallint: 'smallint',
    numeric: 'numeric', decimal: 'numeric', real: 'real',
    date: 'date', jsonb: 'jsonb', json: 'json', bytea: 'bytea',
  };
  return MAP[first] ?? null; // serial/bigserial/enums/user-defined -> null (skip)
}

/** [tableName, [columns]] for every CREATE TABLE in a SQL string. The gate's core parser. */
export function createTableColumns(sql) {
  const out = [];
  const re = /create table(?:\s+if not exists)?\s+(?:public\.)?(\w+)\s*\(/gi;
  let m;
  while ((m = re.exec(sql))) {
    const columns = columnsAt(sql, re.lastIndex - 1);
    if (columns !== null) out.push([m[1].toLowerCase(), columns.map(({ name }) => name)]);
  }
  return out;
}

/**
 * check-data-economics: how long the database has at its present growth.
 *
 * Growth is what the last 7 days added, at each table's own average row size. It is before any trim
 * frees space, so it errs toward warning early. `tables` is [{ bytes, rows, rows_7d }].
 * Days are null when nothing was added (no growth to project) and 0 once a line is passed.
 */
export function databaseRunway(dbBytes, tables, failMb, limitMb) {
  const MB = 1024 * 1024;
  const perDayBytes = tables.reduce((sum, t) => sum + (t.rows > 0 ? (t.rows_7d / 7) * (t.bytes / t.rows) : 0), 0);
  const daysTo = (mb) => (perDayBytes > 0 ? Math.max(0, Math.floor((mb * MB - dbBytes) / perDayBytes)) : null);
  return { mbPerDay: perDayBytes / MB, daysToFail: daysTo(failMb), daysToLimit: daysTo(limitMb) };
}

/** One line a person can act on, sent weekly while the database is past its warning line. */
export function runwayLine(dbMb, runway, failMb, limitMb) {
  const size = `database ${dbMb.toFixed(0)} MB of ${limitMb} MB`;
  if (runway.daysToFail === null) return `${size}; nothing was added in the last 7 days, so no date to give`;
  const fail = runway.daysToFail === 0 ? `past the ${failMb} MB act-now line` : `about ${runway.daysToFail} days to the ${failMb} MB act-now line`;
  return `${size}, growing about ${runway.mbPerDay.toFixed(1)} MB a day before trims: ${fail}, about ${runway.daysToLimit} days to the ${limitMb} MB limit`;
}
